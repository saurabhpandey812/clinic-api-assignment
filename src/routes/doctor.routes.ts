import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { dateOnlySchema, getUtcDayOfWeek } from '../lib/dates';
import { ApiError, asyncHandler, parsePositiveInt, validate } from '../lib/http';
import prisma from '../lib/prisma';
import { generateTimeSlots } from '../lib/slots';

const router = Router();

const slotsQuerySchema = z.object({
    date: dateOnlySchema,
}).passthrough();

router.get('/:id/slots', asyncHandler(async (req: Request, res: Response) => {
    const doctorId = parsePositiveInt(req.params.id);
    const query = validate(slotsQuerySchema, req.query);
    const dayOfWeek = getUtcDayOfWeek(query.date);

    const doctor = await prisma.doctor.findUnique({
        where: { id: doctorId },
        select: { id: true },
    });

    if (!doctor) {
        throw new ApiError(404, 'Doctor not found');
    }

    const schedule = await prisma.doctorSchedule.findFirst({
        where: { doctorId, dayOfWeek },
    });

    if (!schedule) {
        return res.json({ slots: [], message: 'Doctor not available on this day' });
    }

    const allSlots = generateTimeSlots(schedule.startTime, schedule.endTime, schedule.slotDuration);

    const bookedAppointments = await prisma.appointment.findMany({
        where: {
            doctorId,
            date: query.date,
            status: 'BOOKED',
        },
        select: { timeSlot: true },
    });

    const bookedSlots = new Set(bookedAppointments.map((appointment) => appointment.timeSlot));
    const availableSlots = allSlots.filter((slot) => !bookedSlots.has(slot));

    return res.json({ slots: availableSlots });
}));

export default router;
