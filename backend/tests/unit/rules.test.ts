import { expect, test, vi, beforeEach } from 'vitest';
import bcrypt from 'bcryptjs';
import { assertTransition, checkMeetingConflict, isMeetingDate, isMeetingSlot, REQUEST_STATUSES } from '../../../server/src/utils/request-rules.js';
import { getDayName, getDayOfWeekIndex, getSlotStartEnd, TIME_SLOTS } from '../../../server/src/utils/slots.js';
import { computeProfessorAvailability } from '../../../server/src/utils/availability.js';
import { createNotification } from '../../../server/src/utils/notification.js';
import { logAudit } from '../../../server/src/utils/audit.js';

const db = vi.hoisted(() => ({
  user: { findUnique: vi.fn() },
  meetingRequest: { findMany: vi.fn(), findFirst: vi.fn() },
  timetableEntry: { findFirst: vi.fn() },
  notification: { create: vi.fn() },
  auditLog: { create: vi.fn() },
}));
vi.mock('../../../server/src/prisma.js', () => ({ prisma: db }));
vi.mock('../../../server/src/utils/logger.js', () => ({ logger: { error: vi.fn(), warn: vi.fn() } }));

beforeEach(() => {
  vi.resetAllMocks();
  db.user.findUnique.mockResolvedValue({ role: 'PROFESSOR', status: 'ACTIVE', professorProfile: { officeHours: [], blockedDates: [] }, timetableEntries: [] });
  db.meetingRequest.findMany.mockResolvedValue([]);
});

const allowed = new Set(['PENDING:ACCEPTED', 'PENDING:REJECTED', 'PENDING:CANCELLED', 'PENDING:RESCHEDULE_PROPOSED',
  'RESCHEDULE_PROPOSED:PENDING', 'RESCHEDULE_PROPOSED:CANCELLED']);
const matrix = REQUEST_STATUSES.flatMap((from, i) => REQUEST_STATUSES.map((to, j) => ({
  id: String(i * REQUEST_STATUSES.length + j + 1).padStart(3, '0'), from, to, valid: allowed.has(`${from}:${to}`),
})));
test.each(matrix.map(({ id, from, to, valid }) => [id, from, to, valid] as const))(
  'TC-TRANS-%s %s → %s allowed=%s', (_id, from, to, valid) => {
  if (valid) expect(() => assertTransition(from, to)).not.toThrow();
  else expect(() => assertTransition(from, to)).toThrow(`Invalid status transition: ${from} → ${to}`);
});

test.each([
  ['001', '2028-02-29', true], ['002', '2026-02-29', false], ['003', '2026-11-31', false],
  ['004', '2026-11-16T00:00:00Z', false], ['005', undefined, false],
])('TC-VAL-%s validates date %s', (_id, date, valid) => expect(isMeetingDate(date)).toBe(valid));

test('TC-VAL-006 accepts known slots and rejects unknown ones', () => {
  expect(TIME_SLOTS.every(isMeetingSlot)).toBe(true);
  expect(isMeetingSlot('00:00-00:30')).toBe(false);
  expect(isMeetingSlot({ timeSlot: TIME_SLOTS[0] })).toBe(false);
});

test.each([['001', '2026-11-16', 0, 'Monday'], ['002', '2026-11-21', 5, 'Saturday'], ['003', '2026-11-22', 6, 'Sunday']])(
  'TC-SLOT-%s maps the calendar day at midnight', (_id, date, index, day) => {
    expect(getDayOfWeekIndex(String(date))).toBe(index);
    expect(getDayName(Number(index))).toBe(day);
  },
);

test('TC-SLOT-004 adjacent academic periods share a boundary', () => {
  expect(getSlotStartEnd(TIME_SLOTS[0]).end).toBe(getSlotStartEnd(TIME_SLOTS[1]).start);
  expect(getSlotStartEnd('12:10-1:00')).toEqual({ start: '12:10', end: '13:00' });
});

test('TC-SLOT-005 leaves fixed periods open when office hours are empty', async () => {
  const availability = await computeProfessorAvailability('professor', '2026-11-16');
  expect(availability?.officeHours).toEqual([]);
  expect(availability?.slots.map((slot) => slot.status)).toEqual(TIME_SLOTS.map(() => 'FREE'));
});

test('TC-SLOT-006 removes classes and accepted bookings while preserving adjacent periods', async () => {
  const office = { day: 0, startTime: '08:00', endTime: '13:00' };
  db.user.findUnique.mockResolvedValue({ role: 'PROFESSOR', status: 'ACTIVE', professorProfile: { officeHours: [office], blockedDates: [] }, timetableEntries: [{ periodIndex: 0, subject: 'Algorithms' }] });
  db.meetingRequest.findMany.mockResolvedValue([{ timeSlot: TIME_SLOTS[2] }]);
  const availability = await computeProfessorAvailability('professor', '2026-11-16');
  expect(availability?.officeHours).toEqual([office]);
  expect(availability?.slots.slice(0, 3)).toMatchObject([{ status: 'BUSY', reason: 'Class: Algorithms' }, { status: 'FREE' }, { status: 'BUSY', reason: 'Accepted Student Consultation' }]);
  expect(db.meetingRequest.findMany).toHaveBeenCalledWith({ where: { professorId: 'professor', date: '2026-11-16', status: 'ACCEPTED' } });
});

test('TC-SLOT-007 marks every period busy on a blocked date', async () => {
  db.user.findUnique.mockResolvedValue({ role: 'PROFESSOR', status: 'ACTIVE', professorProfile: { officeHours: [], blockedDates: [{ date: '2026-11-16', reason: 'Leave' }] }, timetableEntries: [] });
  const availability = await computeProfessorAvailability('professor', '2026-11-16');
  expect(availability).toMatchObject({ isBlocked: true, blockReason: 'Leave' });
  expect(availability?.slots.every((slot) => slot.status === 'BUSY')).toBe(true);
  expect(db.meetingRequest.findMany).not.toHaveBeenCalled();
});

test('TC-SLOT-008 an unknown professor has no availability', async () => {
  db.user.findUnique.mockResolvedValue(null);
  expect(await computeProfessorAvailability('missing', '2026-11-22')).toBeNull();
});

test('TC-UTIL-001 bcrypt hashes without storing cleartext and compares passwords', async () => {
  const hash = await bcrypt.hash('A fixture password', 4);
  expect(hash).not.toContain('A fixture password');
  expect(await bcrypt.compare('A fixture password', hash)).toBe(true);
  expect(await bcrypt.compare('Wrong password', hash)).toBe(false);
});

test('TC-UTIL-002 persists notification recipient, event and unread status', async () => {
  await createNotification({ userId: 'student', type: 'REQUEST', title: 'Accepted', message: 'Your request was accepted', link: '/requests' });
  expect(db.notification.create).toHaveBeenCalledWith({ data: expect.objectContaining({ userId: 'student', message: 'Your request was accepted', isRead: false }) });
});

test('TC-UTIL-003 writes an audit entry with the actor and record', async () => {
  await logAudit({ actorId: 'professor', actorName: 'Ada', actorRole: 'PROFESSOR', action: 'REQUEST_ACCEPTED', entity: 'MeetingRequest', entityId: 'm1', details: 'Accepted' });
  expect(db.auditLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({ actorId: 'professor', action: 'REQUEST_ACCEPTED', entityId: 'm1', details: 'Accepted' }) });
});

test('TC-CONFLICT-001 past date and elapsed same-day period are rejected', async () => {
  vi.setSystemTime(new Date('2026-11-16T08:00:00Z'));
  try {
    for (const date of ['2026-11-15', '2026-11-16']) {
      expect(await checkMeetingConflict('professor', 'student', date, '8:00-8:50')).toMatchObject({ hasConflict: true, type: 'PAST_DATE' });
    }
    expect(db.user.findUnique).not.toHaveBeenCalled();
    expect(await checkMeetingConflict('professor', 'student', '2026-11-16', '8:50-9:40')).toEqual({ hasConflict: false });
  } finally {
    vi.useRealTimers();
  }
});

test('TC-CONFLICT-002 student class is flagged while the touching period is clear', async () => {
  vi.setSystemTime(new Date('2026-11-15T12:00:00Z'));
  try {
    db.timetableEntry.findFirst.mockResolvedValueOnce({ subject: 'Statistics' }).mockResolvedValueOnce(null);
    expect(await checkMeetingConflict('professor', 'student', '2026-11-16', '8:00-8:50')).toMatchObject({
      hasConflict: true, type: 'STUDENT_CLASS_CONFLICT', reason: expect.stringContaining('Statistics'),
    });
    expect(db.timetableEntry.findFirst).toHaveBeenNthCalledWith(1, { where: { ownerId: 'student', day: 0, periodIndex: 0 } });
    expect(await checkMeetingConflict('professor', 'student', '2026-11-16', '8:50-9:40')).toEqual({ hasConflict: false });
    expect(db.timetableEntry.findFirst).toHaveBeenNthCalledWith(2, { where: { ownerId: 'student', day: 0, periodIndex: 1 } });
  } finally {
    vi.useRealTimers();
  }
});
