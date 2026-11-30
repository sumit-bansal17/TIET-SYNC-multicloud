import { prisma } from '../prisma.js';
import { getDayOfWeekIndex, getSlotStartEnd, TIME_SLOTS } from './slots.js';

export const REQUEST_STATUSES = ['PENDING', 'ACCEPTED', 'REJECTED', 'CANCELLED', 'RESCHEDULE_PROPOSED'] as const;

const transitions: Record<string, readonly string[]> = {
  PENDING: ['ACCEPTED', 'REJECTED', 'CANCELLED', 'RESCHEDULE_PROPOSED'],
  RESCHEDULE_PROPOSED: ['PENDING', 'CANCELLED'],
};

export function assertTransition(from: string, to: string) {
  if (!transitions[from]?.includes(to)) {
    throw Object.assign(new Error(`Invalid status transition: ${from} → ${to}`), { status: 409 });
  }
}

export function isMeetingDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function isMeetingSlot(value: unknown): value is string {
  return typeof value === 'string' && TIME_SLOTS.includes(value);
}

/**
 * Validates whether a time slot has a conflict with classes, blocked dates, or accepted meetings
 */
export async function checkMeetingConflict(professorId: string, studentId: string | undefined, date: string, timeSlot: string) {
  // 1. Check if date is in the past
  const now = new Date().toISOString();
  const todayStr = now.slice(0, 10);
  if (date < todayStr || (date === todayStr && getSlotStartEnd(timeSlot).start <= now.slice(11, 16))) {
    return { hasConflict: true, type: 'PAST_DATE', reason: 'Meeting date must be in the future.' };
  }

  const dayIndex = getDayOfWeekIndex(date);
  const periodIndex = TIME_SLOTS.indexOf(timeSlot);

  // 2. Check Professor Blocked Dates
  const prof = await prisma.user.findUnique({
    where: { id: professorId },
    include: {
      professorProfile: {
        include: { blockedDates: true, officeHours: true },
      },
      timetableEntries: {
        where: { day: dayIndex },
      },
    },
  });

  if (!prof || prof.role !== 'PROFESSOR' || prof.status !== 'ACTIVE') {
    return { hasConflict: true, type: 'NOT_FOUND', reason: 'Professor not found.' };
  }

  const blocked = prof.professorProfile?.blockedDates.find((b) => b.date === date);
  if (blocked) {
    return {
      hasConflict: true,
      type: 'PROFESSOR_BLOCKED',
      reason: `Professor is unavailable on this date (${blocked.reason}).`,
    };
  }

  // 3. Check Professor Teaching Classes at this period
  if (periodIndex >= 0) {
    const profClass = prof.timetableEntries.find((t) => t.periodIndex === periodIndex);
    if (profClass) {
      return {
        hasConflict: true,
        type: 'PROFESSOR_CLASS_CONFLICT',
        reason: `Professor is teaching "${profClass.subject}" at this period.`,
      };
    }
  }

  // 4. Check Professor already has an ACCEPTED meeting at this slot
  const profAcceptedMeeting = await prisma.meetingRequest.findFirst({
    where: {
      professorId,
      date,
      timeSlot,
      status: 'ACCEPTED',
    },
  });

  if (profAcceptedMeeting) {
    return {
      hasConflict: true,
      type: 'PROFESSOR_MEETING_BUSY',
      reason: 'This consultation slot is already booked and confirmed with another student.',
    };
  }

  // 5. Check Student's own class schedule conflict (if studentId provided)
  if (studentId && periodIndex >= 0) {
    const studentClass = await prisma.timetableEntry.findFirst({
      where: {
        ownerId: studentId,
        day: dayIndex,
        periodIndex,
      },
    });

    if (studentClass) {
      return {
        hasConflict: true,
        type: 'STUDENT_CLASS_CONFLICT',
        reason: `You have a scheduled academic class "${studentClass.subject}" at this time.`,
      };
    }
  }

  return { hasConflict: false };
}
