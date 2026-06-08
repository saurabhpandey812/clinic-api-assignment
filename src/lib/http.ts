import { NextFunction, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { ZodType } from 'zod';

export class ApiError extends Error {
    statusCode: number;
    details?: unknown;

    constructor(statusCode: number, message: string, details?: unknown) {
        super(message);
        this.statusCode = statusCode;
        this.details = details;
    }
}

type AsyncRoute = (req: Request, res: Response, next: NextFunction) => Promise<unknown>;

export function asyncHandler(handler: AsyncRoute) {
    return (req: Request, res: Response, next: NextFunction) => {
        Promise.resolve(handler(req, res, next)).catch(next);
    };
}

export function validate<T>(schema: ZodType<T>, input: unknown): T {
    const result = schema.safeParse(input);

    if (!result.success) {
        throw new ApiError(400, 'Validation failed', result.error.flatten());
    }

    return result.data;
}

export function parsePositiveInt(value: string, fieldName = 'id'): number {
    const parsed = Number(value);

    if (!Number.isInteger(parsed) || parsed <= 0) {
        throw new ApiError(400, `${fieldName} must be a positive integer`);
    }

    return parsed;
}

export function notFoundHandler(_req: Request, _res: Response, next: NextFunction) {
    next(new ApiError(404, 'Route not found'));
}

export function errorHandler(error: unknown, _req: Request, res: Response, _next: NextFunction) {
    if (error instanceof ApiError) {
        return res.status(error.statusCode).json({
            error: error.message,
            details: error.details,
        });
    }

    if (isHttpClientError(error)) {
        return res.status(error.status).json({ error: error.message || 'Bad request' });
    }

    if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002') {
            return res.status(409).json({
                error: 'A record with the same unique value already exists',
                details: error.meta,
            });
        }

        if (error.code === 'P2003') {
            return res.status(400).json({
                error: 'Related record does not exist',
                details: error.meta,
            });
        }

        if (error.code === 'P2025') {
            return res.status(404).json({ error: 'Record not found' });
        }
    }

    console.error(error);
    return res.status(500).json({ error: 'Internal server error' });
}

function isHttpClientError(error: unknown): error is { status: number; message?: string } {
    if (!error || typeof error !== 'object') {
        return false;
    }

    const maybeError = error as { status?: unknown };
    return typeof maybeError.status === 'number' && maybeError.status >= 400 && maybeError.status < 500;
}
