import bcrypt from 'bcryptjs';
import type { PrismaClient, Prisma } from '@prisma/client';
import { MONDAY } from './environment.js';

export const PASSWORD = 'Fixture!123';
export const users = {
  student: { id: 'student', name: 'Sam Student', email: 'sam@thapar.edu', role: 'STUDENT' },
  other: { id: 'other', name: 'Casey Student', email: 'casey@thapar.edu', role: 'STUDENT' },
  professor: { id: 'professor', name: 'Ada Faculty', email: 'ada@thapar.edu', role: 'PROFESSOR' },
  otherProfessor: { id: 'other-professor', name: 'Zoe Faculty', email: 'zoe@thapar.edu', role: 'PROFESSOR' },
  admin: { id: 'admin', name: 'Alex Admin', email: 'alex@thapar.edu', role: 'ADMIN' },
} as const;
export type Account = keyof typeof users;
export const department = { id: 'cs', name: 'CSED', fullName: 'Computer Science', code: 'CSE' };
export const classroom = { id: 'lab', name: 'Zeta Lab', block: 'A', floor: '1', capacity: 40, code: 'A101', type: 'LAB' };
export const booking = { professorId: users.professor.id, date: MONDAY, timeSlot: '8:00-8:50', reason: 'Review the project outline' };
export const PDF = Buffer.from('%PDF-1.4\n%%EOF\n');

export function timetable(prisma: PrismaClient, fields: Partial<Prisma.TimetableEntryUncheckedCreateInput> = {}) {
  return prisma.timetableEntry.create({ data: { ownerId: users.professor.id, day: 0, periodIndex: 2, subject: 'Algorithms', ...fields } });
}

export function meeting(prisma: PrismaClient, fields: Partial<Prisma.MeetingRequestUncheckedCreateInput> = {}) {
  return prisma.meetingRequest.create({ data: {
    ...booking, studentId: users.student.id, startTime: '08:00', endTime: '08:50', ...fields,
  } });
}

export function officeHours(prisma: PrismaClient, fields: Partial<Prisma.OfficeHourUncheckedCreateInput> = {}) {
  return prisma.officeHour.create({ data: {
    professorId: 'profile-professor', day: 0, dayName: 'Monday', startTime: '08:00', endTime: '13:00', ...fields,
  } });
}

const passwordHash = bcrypt.hashSync(PASSWORD, 10);
export async function seed(prisma: PrismaClient) {
  await prisma.department.createMany({ data: [department, { id: 'ee', name: 'ECED' }] });
  await prisma.classroom.createMany({ data: [classroom, { ...classroom, id: 'hall', name: 'Alpha Hall', block: 'B', code: 'B201', type: 'LECTURE_HALL', capacity: 100 }] });
  for (const account of Object.values(users)) {
    await prisma.user.create({ data: {
      ...account, passwordHash,
      ...(account.role === 'STUDENT' && { studentProfile: { create: { rollNo: account.id, branch: 'Computer Science', year: '3rd Year' } } }),
      ...(account.role === 'PROFESSOR' && { professorProfile: { create: {
        id: `profile-${account.id}`, teacherCode: account.id, departmentId: account.id === 'professor' ? 'cs' : 'ee', officeLocation: 'Faculty Block',
      } } }),
    } });
  }
  await officeHours(prisma);
}
