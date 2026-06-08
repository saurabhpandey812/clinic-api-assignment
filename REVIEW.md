# Code Review

## Summary

The starter API worked for happy-path requests, but it trusted input, used weak schema constraints, returned incorrect HTTP responses, and missed the core appointment rules. I fixed the schema, added request validation and centralized error handling, implemented available-slot filtering, enforced appointment status transitions, and made daily token generation safe under concurrent bookings.

## Schema Issues

### Appointment status was a free-form string

- What: `Appointment.status` accepted any string.
- Why: Invalid values such as `DONE`, `pending`, or `abc` could be stored and would break status-dependent logic.
- Fix: Added an `AppointmentStatus` enum with `BOOKED`, `COMPLETED`, and `CANCELLED`.

### Patient gender had inconsistent values

- What: Seed data stored `Male`, `Female`, and `male`.
- Why: Inconsistent casing makes filtering and reporting unreliable.
- Fix: Added a `Gender` enum and normalized seed values to `MALE`, `FEMALE`, and `OTHER`.

### Appointment date included time data

- What: Appointments used a general `DateTime` for a clinic visit date.
- Why: Comparing exact `DateTime` values can miss records on the same day and breaks daily token reset logic.
- Fix: Changed appointment `date` to `DateTime @db.Date` and parse API dates as `YYYY-MM-DD`.

### Token numbers were optional and not unique

- What: `tokenNumber` was nullable and had no uniqueness constraint.
- Why: A booked appointment should always have a token, and duplicate tokens for the same day are invalid.
- Fix: Made `tokenNumber` required and added `@@unique([date, tokenNumber])`.

### Money used floating point

- What: `consultationFee` used `Float`.
- Why: Floating-point values are unsafe for money because of rounding behavior.
- Fix: Changed it to `Decimal @db.Decimal(10, 2)`.

### Missing uniqueness and indexes

- What: Doctor and patient phones were not unique, schedules could duplicate, and common lookup paths were not indexed.
- Why: Duplicate seed runs created duplicate doctors/patients, and appointment/slot queries need predictable performance.
- Fix: Added unique phone constraints, a unique schedule key, and indexes for specialization, patient name, doctor/date/slot, patient/date, and status.

## API Issues

### Environment variables loaded too late

- What: `dotenv.config()` in `src/index.ts` ran after route imports, and routes import the Prisma client.
- Why: `DATABASE_URL` could be missing when Prisma was constructed.
- Fix: Switched to `import 'dotenv/config'` and also load it in `src/lib/prisma.ts` and `prisma/seed.ts`.

### Missing input validation

- What: Handlers trusted raw body/query/params and used loose `parseInt`.
- Why: Invalid IDs, dates, phone numbers, statuses, and times could reach Prisma or produce surprising behavior.
- Fix: Added Zod validation for request bodies and query params, plus strict positive integer parsing.

### Incorrect HTTP semantics

- What: Creates returned `200`, missing records returned `null` with `200`, and most errors became generic `500`.
- Why: Clients cannot distinguish bad input, missing records, conflicts, and server failures.
- Fix: Added centralized error handling and now return `201`, `400`, `404`, `409`, and `500` appropriately.

### Search was too limited

- What: Patient search only used `startsWith` on name.
- Why: Users often search by partial name or phone.
- Fix: Search now checks partial case-insensitive names and phone numbers, with a result limit.

## Business Logic Fixes

### Slot availability ignored existing bookings

- What: `/api/doctors/:id/slots` returned every generated slot from the doctor's schedule.
- Why: Already booked slots appeared available.
- Fix: The endpoint now loads `BOOKED` appointments for the doctor/date and filters those slots out.

### Slot generation could overrun schedule end time

- What: The old generator included any start time before `endTime`.
- Why: A `12:50` slot with a 15-minute duration would exceed a `13:00` end time.
- Fix: Slot generation now only includes slots where `start + duration <= end`.

### Status updates allowed invalid transitions

- What: `PATCH /api/appointments/:id/status` accepted any status from any current state.
- Why: Completed or cancelled appointments could be reopened or changed incorrectly.
- Fix: Implemented the required state machine: `BOOKED` can become `COMPLETED` or `CANCELLED`; terminal states cannot change.

### Daily token generation was race-prone

- What: Booking used `count + 1`.
- Why: Two concurrent bookings could receive the same token.
- Fix: Booking now runs in a serializable transaction, takes PostgreSQL advisory locks for the day and doctor/date/slot, reads the current max token, and relies on the database-level unique daily token constraint.

### Booking did not validate doctor schedule

- What: An appointment could be created for any time slot.
- Why: Patients could book outside office hours or on unavailable days.
- Fix: Booking now verifies the doctor exists, patient exists, schedule exists for the requested day, and `timeSlot` is one of the generated schedule slots.

## Seed Fixes

- What: `npm run seed` created duplicates on every run and used inconsistent gender values.
- Why: The seed script became incompatible with uniqueness constraints and polluted the database.
- Fix: Doctors and patients now use `upsert`, schedules use `createMany(..., skipDuplicates: true)`, and enum values are normalized.

## Remaining Production Notes

- Prisma `db push` is acceptable for this assignment, but production should use checked-in Prisma migrations.
- Prisma schema does not support all PostgreSQL check constraints directly; for a production migration, I would add database checks for `dayOfWeek`, positive `slotDuration`, and strict `HH:mm` time columns.
- For very high booking volume, I would add automated tests around concurrent booking retries and status transitions.
