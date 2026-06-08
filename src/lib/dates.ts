import { z } from 'zod';

const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export const dateOnlySchema = z.string().regex(DATE_ONLY_PATTERN, 'Expected date in YYYY-MM-DD format').transform((value, ctx) => {
    const [year, month, day] = value.split('-').map(Number);
    const parsed = new Date(Date.UTC(year, month - 1, day));

    if (
        parsed.getUTCFullYear() !== year ||
        parsed.getUTCMonth() !== month - 1 ||
        parsed.getUTCDate() !== day
    ) {
        ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'Invalid calendar date',
        });

        return z.NEVER;
    }

    return parsed;
});

export function toDateKey(date: Date): string {
    return date.toISOString().slice(0, 10);
}

export function getUtcDayOfWeek(date: Date): number {
    return date.getUTCDay();
}
