import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { dateOnlySchema } from '../lib/dates';
import { ApiError, asyncHandler, parsePositiveInt, validate } from '../lib/http';
import prisma from '../lib/prisma';

const router = Router();

const genderSchema = z.preprocess(
    (value) => (typeof value === 'string' ? value.trim().toUpperCase() : value),
    z.enum(['MALE', 'FEMALE', 'OTHER'])
);

const createPatientSchema = z.object({
    name: z.string().trim().min(1).max(120),
    phone: z.string().trim().regex(/^\+?[0-9]{7,15}$/, 'Phone must contain 7 to 15 digits'),
    dateOfBirth: dateOnlySchema
        .refine((date) => date <= new Date(), 'dateOfBirth cannot be in the future')
        .optional()
        .nullable(),
    gender: genderSchema.optional().nullable(),
}).strict();

const searchPatientsSchema = z.object({
    search: z.string().trim().min(1).max(120).optional(),
}).passthrough();

router.post('/', asyncHandler(async (req: Request, res: Response) => {
    const body = validate(createPatientSchema, req.body);

    const patient = await prisma.patient.create({
        data: {
            name: body.name,
            phone: body.phone,
            dateOfBirth: body.dateOfBirth ?? null,
            gender: body.gender ?? null,
        },
    });

    return res.status(201).json(patient);
}));

router.get('/', asyncHandler(async (req: Request, res: Response) => {
    const query = validate(searchPatientsSchema, req.query);

    const patients = await prisma.patient.findMany({
        where: query.search
            ? {
                OR: [
                    { name: { contains: query.search, mode: 'insensitive' } },
                    { phone: { contains: query.search } },
                ],
            }
            : undefined,
        orderBy: { createdAt: 'desc' },
        take: 50,
    });

    return res.json(patients);
}));

router.get('/:id', asyncHandler(async (req: Request, res: Response) => {
    const id = parsePositiveInt(req.params.id);

    const patient = await prisma.patient.findUnique({
        where: { id },
    });

    if (!patient) {
        throw new ApiError(404, 'Patient not found');
    }

    return res.json(patient);
}));

export default router;
