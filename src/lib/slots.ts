const TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

export function isTime(value: string): boolean {
    return TIME_PATTERN.test(value);
}

function timeToMinutes(value: string): number {
    const [hours, minutes] = value.split(':').map(Number);
    return hours * 60 + minutes;
}

function minutesToTime(value: number): string {
    const hours = Math.floor(value / 60);
    const minutes = value % 60;

    return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`;
}

export function generateTimeSlots(start: string, end: string, durationMinutes: number): string[] {
    if (!isTime(start) || !isTime(end) || !Number.isInteger(durationMinutes) || durationMinutes <= 0) {
        return [];
    }

    const slots: string[] = [];
    let currentMinutes = timeToMinutes(start);
    const endMinutes = timeToMinutes(end);

    while (currentMinutes + durationMinutes <= endMinutes) {
        slots.push(minutesToTime(currentMinutes));
        currentMinutes += durationMinutes;
    }

    return slots;
}
