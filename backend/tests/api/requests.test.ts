import { expect, test } from 'vitest';
import { api, prisma, token } from '../helpers/api.js';
import { booking, meeting, PDF, timetable, users, type Account } from '../helpers/fixtures.js';

function create(as: Account = 'student', overrides: Record<string, unknown> = {}) {
  return api.post('/api/requests').auth(token(as), { type: 'bearer' }).send({ ...booking, ...overrides });
}

function action(id: string, name: string, as: Account, body = {}) {
  return api.patch(`/api/requests/${id}${name ? '/' + name : ''}`).auth(token(as), { type: 'bearer' }).send(body);
}

test('TC-REQ-001 creates a pending request, notification and audit log', async () => {
  const result = await create().expect(201);
  expect(result.body).toMatchObject({ ...booking, studentId: users.student.id, rawStatus: 'PENDING', attachmentName: null });
  expect(await prisma.notification.findFirst()).toMatchObject({ userId: users.professor.id, title: 'New Meeting Request' });
  expect(await prisma.auditLog.findFirst()).toMatchObject({ entityId: result.body.id, action: 'REQUEST_SUBMITTED' });
});

test.each([
  ['002', 'missing reason', { reason: '' }, 400],
  ['003', 'past date', { date: '2026-11-14' }, 409],
  ['004', 'whitespace reason', { reason: '   ' }, 400],
  ['005', 'unknown slot', { timeSlot: 'invalid' }, 400],
  ['006', 'invalid calendar date', { date: '2026-11-31' }, 400],
  ['007', 'unknown professor', { professorId: 'missing' }, 409],
])('TC-REQ-%s rejects %s', async (_id, _name, overrides, status) => {
  const res = await create('student', overrides).expect(status);
  expect(res.body.error).toEqual(expect.any(String));
  expect(await prisma.meetingRequest.count()).toBe(0);
});

test.each([['008', 'professor', 'PROFESSOR_CLASS_CONFLICT'], ['009', 'student', 'STUDENT_CLASS_CONFLICT']] as const)(
  'TC-REQ-%s rejects a %s class conflict', async (_id, account, kind) => {
    await timetable(prisma, { ownerId: users[account].id, periodIndex: 0 });
    expect((await create().expect(409)).body).toMatchObject({ conflictType: kind, error: expect.any(String) });
  },
);

test('TC-REQ-010 creates a request with a PDF and restricts file download to participants and admin', async () => {
  const res = await api.post('/api/requests').auth(token('student'), { type: 'bearer' })
    .field(booking).attach('attachment', PDF, 'project draft.pdf').expect(201);
  expect(res.body).toMatchObject({ attachmentName: 'project draft.pdf', rawStatus: 'PENDING' });
  expect(res.body.attachmentUrl).toMatch(/project_draft_[\w-]+\.pdf$/);
  for (const role of ['student', 'professor', 'admin'] as const) {
    const download = await api.get(`/api/requests/${res.body.id}/attachment`).auth(token(role), { type: 'bearer' }).expect(200);
    expect(download.body).toEqual(PDF);
  }
  const denied = await api.get(`/api/requests/${res.body.id}/attachment`).auth(token('other'), { type: 'bearer' }).expect(403);
  expect(denied.body.error).toMatch(/not authorized/);
  await api.get(res.body.attachmentUrl).expect(404);
});

test.each([
  ['011', 'invalid extension', Buffer.from('plain text'), 'draft.txt', 400],
  ['012', 'oversized PDF', Buffer.alloc(10 * 1024 * 1024 + 1), 'draft.pdf', 413],
] as const)('TC-REQ-%s rejects %s', async (_id, _name, contents, file, status) => {
  const res = await api.post('/api/requests').auth(token('student'), { type: 'bearer' })
    .field(booking).attach('attachment', contents, file).expect(status);
  expect(res.body.error).toEqual(expect.any(String));
});

test('TC-REQ-013 updates pending time and then cancels as owner', async () => {
  const { id } = await meeting(prisma);
  const moved = await action(id, 'reschedule', 'student', { newDate: booking.date, newSlot: '8:50-9:40' }).expect(200);
  expect(moved.body).toMatchObject({ rawStatus: 'PENDING', timeSlot: '8:50-9:40', startTime: '08:50' });
  const cancelled = await action(id, 'cancel', 'student').expect(200);
  expect(cancelled.body.rawStatus).toBe('CANCELLED');
});

test('TC-REQ-014 addressed professor accepts and the student is notified', async () => {
  const { id } = await meeting(prisma);
  expect((await action(id, 'accept', 'professor').expect(200)).body.rawStatus).toBe('ACCEPTED');
  expect(await prisma.notification.findFirst()).toMatchObject({ userId: users.student.id, title: 'Meeting Accepted' });
  expect(await prisma.auditLog.findFirst()).toMatchObject({ action: 'REQUEST_ACCEPTED', entityId: id });
});

test('TC-REQ-015 addressed professor rejects with a visible remark', async () => {
  const { id } = await meeting(prisma);
  const res = await action(id, 'reject', 'professor', { remark: 'At a seminar' }).expect(200);
  expect(res.body).toMatchObject({ rawStatus: 'REJECTED', professorRemark: 'At a seminar' });
  expect(await prisma.notification.findFirst()).toMatchObject({ title: 'Meeting Declined', message: expect.stringContaining('At a seminar') });
});

test.each([['016', true, 'PENDING'], ['017', false, 'CANCELLED']] as const)(
  'TC-REQ-%s proposal response %s transitions to %s', async (_id, accept, next) => {
    const { id } = await meeting(prisma);
    const proposed = await action(id, 'suggest-time', 'professor', { proposedDate: booking.date, proposedSlot: '8:50-9:40' }).expect(200);
    expect(proposed.body).toMatchObject({ rawStatus: 'RESCHEDULE_PROPOSED', proposedSlot: '8:50-9:40' });
    expect(await prisma.notification.findFirst()).toMatchObject({ title: 'Reschedule Proposed', userId: users.student.id });
    const response = await action(id, 'respond-reschedule', 'student', { accept }).expect(200);
    expect(response.body).toMatchObject({ rawStatus: next, ...(accept && { timeSlot: '8:50-9:40', startTime: '08:50' }) });
  },
);

test.each([
  ['018', 'cancel', 'other'], ['019', 'accept', 'otherProfessor'], ['020', 'reject', 'otherProfessor'],
  ['021', 'accept', 'student'], ['022', '', 'other'],
] as const)('TC-REQ-%s action %s denies %s', async (_id, route, account) => {
  const { id } = await meeting(prisma);
  const res = await action(id, route, account, { status: 'accepted' }).expect(403);
  expect(res.body.error).toEqual(expect.any(String));
  expect((await prisma.meetingRequest.findUnique({ where: { id } }))?.status).toBe('PENDING');
});

test('TC-REQ-023 cancelled requests cannot be accepted', async () => {
  const { id } = await meeting(prisma, { status: 'CANCELLED' });
  expect((await action(id, 'accept', 'professor').expect(409)).body.error).toMatch(/Invalid status transition/);
});

test.each([['024', false], ['025', true]] as const)('TC-REQ-%s prevents double booking (parallel %s)', async (_id, parallel) => {
  const first = await meeting(prisma);
  const second = await meeting(prisma, { studentId: users.other.id });
  const accept = (id: string) => action(id, 'accept', 'professor');
  const results = parallel ? await Promise.all([accept(first.id), accept(second.id)]) : [await accept(first.id), await accept(second.id)];
  expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  expect(results.find((r) => r.status === 409)?.body.error).toMatch(/already been booked/);
  expect(await prisma.meetingRequest.count({ where: { status: 'ACCEPTED' } })).toBe(1);
});

test('TC-REQ-026 blocks stale proposal if the proposed period was booked in the meantime', async () => {
  const { id } = await meeting(prisma);
  const newSlot = '8:50-9:40';
  expect((await action(id, 'suggest-time', 'professor', { proposedDate: booking.date, proposedSlot: newSlot }).expect(200)).body.rawStatus).toBe('RESCHEDULE_PROPOSED');
  await meeting(prisma, { studentId: users.other.id, timeSlot: newSlot, startTime: '08:50', endTime: '09:40', status: 'ACCEPTED' });
  expect((await action(id, 'respond-reschedule', 'student', { accept: true }).expect(409)).body.error).toMatch(/already booked/);
  expect((await prisma.meetingRequest.findUnique({ where: { id } }))?.status).toBe('RESCHEDULE_PROPOSED');
});

test('TC-REQ-027 validates proposal responses and delivers notice and audit to the professor', async () => {
  const { id } = await meeting(prisma);
  await action(id, 'suggest-time', 'professor', { proposedDate: booking.date, proposedSlot: '8:50-9:40' }).expect(200);
  expect((await action(id, 'respond-reschedule', 'student', { accept: 'false' }).expect(400)).body.error).toMatch(/boolean/);
  expect((await action(id, 'respond-reschedule', 'student', { accept: true }).expect(200)).body.rawStatus).toBe('PENDING');
  expect(await prisma.notification.findMany({ where: { userId: 'professor' } })).toContainEqual(expect.objectContaining({ title: 'Proposed Time Agreed' }));
  expect(await prisma.auditLog.findMany({ where: { entityId: id } })).toContainEqual(expect.objectContaining({ actorId: 'student', action: 'REQUEST_RESCHEDULE_AGREED' }));
});
