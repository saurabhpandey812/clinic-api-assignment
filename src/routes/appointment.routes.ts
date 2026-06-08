import { Router, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { dateOnlySchema, getUtcDayOfWeek, toDateKey } from '../lib/dates';
import { ApiError, asyncHandler, parsePositiveInt, validate } from '../lib/http';
import prisma from '../lib/prisma';
import { generateTimeSlots, isTime } from '../lib/slots';

const router = Router();

const positiveQueryIdSchema = z.string().regex(/^\d+$/, 'Expected a positive integer').transform(Number).refine(
    (value) => value > 0,
    'Expected a positive integer'
);

const timeSlotSchema = z.string().trim().refine(isTime, 'Expected timeSlot in HH:mm format');

const createAppointmentSchema = z.object({
    patientId: z.number().int().positive(),
    doctorId: z.number().int().positive(),
    date: dateOnlySchema,
    timeSlot: timeSlotSchema,
}).strict();

const appointmentStatusSchema = z.preprocess(
    (value) => (typeof value === 'string' ? value.trim().toUpperCase() : value),
    z.enum(['BOOKED', 'COMPLETED', 'CANCELLED'])
);

const updateStatusSchema = z.object({
    status: appointmentStatusSchema,
}).strict();

const listAppointmentsSchema = z.object({
    doctorId: positiveQueryIdSchema.optional(),
    date: dateOnlySchema.optional(),
}).passthrough();

async function acquireTransactionLock(tx: Prisma.TransactionClient, key: string): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
}

function isRetryableBookingError(error: unknown): boolean {
    return error instanceof Prisma.PrismaClientKnownRequestError && ['P2002', 'P2034'].includes(error.code);
}

async function createAppointmentWithRetry(data: z.infer<typeof createAppointmentSchema>) {
    const maxAttempts = 3;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        try {
            return await prisma.$transaction(async (tx) => {
                const dateKey = toDateKey(data.date);

                await acquireTransactionLock(tx, `appointment-day:${dateKey}`);
                await acquireTransactionLock(tx, `appointment-slot:${data.doctorId}:${dateKey}:${data.timeSlot}`);

                const patient = await tx.patient.findUnique({
                    where: { id: data.patientId },
                    select: { id: true },
                });

                if (!patient) {
                    throw new ApiError(404, 'Patient not found');
                }

                const doctor = await tx.doctor.findUnique({
                    where: { id: data.doctorId },
                    select: { id: true },
                });

                if (!doctor) {
                    throw new ApiError(404, 'Doctor not found');
                }

                const schedule = await tx.doctorSchedule.findFirst({
                    where: {
                        doctorId: data.doctorId,
                        dayOfWeek: getUtcDayOfWeek(data.date),
                    },
                });

                if (!schedule) {
                    throw new ApiError(409, 'Doctor is not available on this date');
                }

                const allowedSlots = generateTimeSlots(schedule.startTime, schedule.endTime, schedule.slotDuration);

                if (!allowedSlots.includes(data.timeSlot)) {
                    throw new ApiError(409, 'Requested timeSlot is outside the doctor schedule');
                }

                const existingBooking = await tx.appointment.findFirst({
                    where: {
                        doctorId: data.doctorId,
                        date: data.date,
                        timeSlot: data.timeSlot,
                        status: 'BOOKED',
                    },
                    select: { id: true },
                });

                if (existingBooking) {
                    throw new ApiError(409, 'Slot is already booked');
                }

                const lastToken = await tx.appointment.findFirst({
                    where: { date: data.date },
                    orderBy: { tokenNumber: 'desc' },
                    select: { tokenNumber: true },
                });

                const tokenNumber = (lastToken?.tokenNumber ?? 0) + 1;

                return tx.appointment.create({
                    data: {
                        patientId: data.patientId,
                        doctorId: data.doctorId,
                        date: data.date,
                        timeSlot: data.timeSlot,
                        tokenNumber,
                        status: 'BOOKED',
                    },
                    include: {
                        patient: true,
                        doctor: true,
                    },
                });
            }, {
                isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
            });
        } catch (error) {
            if (attempt < maxAttempts && isRetryableBookingError(error)) {
                continue;
            }

            throw error;
        }
    }

    throw new ApiError(409, 'Could not book appointment, please retry');
}

router.post('/', asyncHandler(async (req: Request, res: Response) => {
    const body = validate(createAppointmentSchema, req.body);
    const appointment = await createAppointmentWithRetry(body);

    return res.status(201).json(appointment);
}));

router.patch('/:id/status', asyncHandler(async (req: Request, res: Response) => {
    const id = parsePositiveInt(req.params.id);
    const body = validate(updateStatusSchema, req.body);

    const appointment = await prisma.appointment.findUnique({
        where: { id },
    });

    if (!appointment) {
        throw new ApiError(404, 'Appointment not found');
    }

    if (appointment.status !== 'BOOKED' || !['COMPLETED', 'CANCELLED'].includes(body.status)) {
        throw new ApiError(409, `Invalid status transition from ${appointment.status} to ${body.status}`);
    }

    const updatedAppointment = await prisma.appointment.update({
        where: { id },
        data: { status: body.status },
    });

    return res.json(updatedAppointment);
}));

router.get('/', asyncHandler(async (req: Request, res: Response) => {
    const query = validate(listAppointmentsSchema, req.query);

    const appointments = await prisma.appointment.findMany({
        where: {
            doctorId: query.doctorId,
            date: query.date,
        },
        include: {
            patient: true,
            doctor: true,
        },
        orderBy: [
            { date: 'asc' },
            { timeSlot: 'asc' },
        ],
    });

    return res.json(appointments);
}));

router.get('/:id', asyncHandler(async (req: Request, res: Response) => {
    const id = parsePositiveInt(req.params.id);

    const appointment = await prisma.appointment.findUnique({
        where: { id },
        include: {
            patient: true,
            doctor: true,
        },
    });

    if (!appointment) {
        throw new ApiError(404, 'Appointment not found');
    }

    return res.json(appointment);
}));

export default router;
