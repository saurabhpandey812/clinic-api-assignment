import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
    const drSharma = await prisma.doctor.upsert({
        where: { phone: '9876543210' },
        update: {
            name: 'Dr. Priya Sharma',
            specialization: 'Pediatrics',
            consultationFee: 500,
        },
        create: {
            name: 'Dr. Priya Sharma',
            specialization: 'Pediatrics',
            phone: '9876543210',
            consultationFee: 500,
        },
    });

    const drPatel = await prisma.doctor.upsert({
        where: { phone: '9876543211' },
        update: {
            name: 'Dr. Amit Patel',
            specialization: 'General Medicine',
            consultationFee: 400,
        },
        create: {
            name: 'Dr. Amit Patel',
            specialization: 'General Medicine',
            phone: '9876543211',
            consultationFee: 400,
        },
    });

    await prisma.doctorSchedule.createMany({
        data: [
            ...[1, 2, 3, 4, 5].map((dayOfWeek) => ({
                doctorId: drSharma.id,
                dayOfWeek,
                startTime: '09:00',
                endTime: '13:00',
                slotDuration: 15,
            })),
            ...[1, 3, 5].map((dayOfWeek) => ({
                doctorId: drPatel.id,
                dayOfWeek,
                startTime: '10:00',
                endTime: '16:00',
                slotDuration: 20,
            })),
        ],
        skipDuplicates: true,
    });

    const patients = [
        { name: 'Rahul Verma', phone: '9988776655', gender: 'MALE', dateOfBirth: new Date('2020-05-15') },
        { name: 'Sneha Gupta', phone: '9988776656', gender: 'FEMALE', dateOfBirth: new Date('2019-11-20') },
        { name: 'Arjun Singh', phone: '9988776657', gender: 'MALE', dateOfBirth: new Date('2021-01-10') },
    ] as const;

    for (const patient of patients) {
        await prisma.patient.upsert({
            where: { phone: patient.phone },
            update: {
                name: patient.name,
                gender: patient.gender,
                dateOfBirth: patient.dateOfBirth,
            },
            create: patient,
        });
    }

    console.log('Seed data created successfully');
}

main()
    .catch((error) => {
        console.error(error);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
