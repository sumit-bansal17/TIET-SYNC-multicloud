import { expect, test } from 'vitest';
import { api, loginAs, prisma, token } from '../helpers/api.js';
import { booking, meeting, users } from '../helpers/fixtures.js';

test('TC-INT-001 meeting decisions are consistent across role views, notifications and audit', async () => {
  const student = await loginAs('student');
  const professor = await loginAs('professor');
  const admin = await loginAs('admin');
  for (const login of [student, professor, admin]) {
    expect(login.status).toBe(200);
    expect(login.body.token).toEqual(expect.any(String));
  }
  const created = await api.post('/api/requests').auth(student.body.token, { type: 'bearer' }).send(booking).expect(201);
  expect(created.body.rawStatus).toBe('PENDING');
  await meeting(prisma, { studentId: users.other.id, professorId: users.otherProfessor.id, reason: 'Unrelated private meeting' });
  const mine = await api.get('/api/requests/mine?status=pending').auth(student.body.token, { type: 'bearer' }).expect(200);
  const incoming = await api.get('/api/requests/incoming?status=pending').auth(professor.body.token, { type: 'bearer' }).expect(200);
  expect(mine.body.map(({ id }: { id: string }) => id)).toEqual([created.body.id]);
  expect(incoming.body.map(({ id }: { id: string }) => id)).toEqual([created.body.id]);
  expect((await api.get('/api/requests/incoming').auth(student.body.token, { type: 'bearer' }).expect(403)).body.error).toMatch(/Access denied/);

  const accepted = await api.patch(`/api/requests/${created.body.id}/accept`).auth(professor.body.token, { type: 'bearer' }).send({}).expect(200);
  expect(accepted.body).toMatchObject({ id: created.body.id, rawStatus: 'ACCEPTED', date: booking.date });
  const inbox = await api.get('/api/notifications/student').auth(student.body.token, { type: 'bearer' }).expect(200);
  expect(inbox.body).toContainEqual(expect.objectContaining({ title: 'Meeting Accepted', isRead: false }));
  const audit = await api.get('/api/admin/audit-logs').auth(admin.body.token, { type: 'bearer' }).expect(200);
  expect(audit.body).toEqual(expect.arrayContaining([
    expect.objectContaining({ entityId: created.body.id, action: 'REQUEST_SUBMITTED', actorId: 'student' }),
    expect.objectContaining({ entityId: created.body.id, action: 'REQUEST_ACCEPTED', actorId: 'professor' }),
  ]));
});

test('TC-INT-002 timetable import updates conflict results and does not leak a peer’s data', async () => {
  const auth = (role: 'student' | 'other') => ({ Authorization: `Bearer ${token(role)}` });
  const importResult = await api.post('/api/timetable/me/import').set(auth('student')).send({
    csvData: 'Monday,0,Imported Algorithms,A101',
  }).expect(200);
  expect(importResult.body).toMatchObject({ count: 1, entries: [{ subject: 'Imported Algorithms', ownerId: 'student' }] });
  const path = '/api/requests/check-conflict';
  const query = { professorId: booking.professorId, studentId: users.student.id, date: booking.date, timeSlot: booking.timeSlot };
  expect((await api.get(path).set(auth('student')).query(query).expect(200)).body).toMatchObject({
    hasConflict: true, type: 'STUDENT_CLASS_CONFLICT', reason: expect.stringContaining('Imported Algorithms'),
  });
  expect((await api.get(path).set(auth('other')).query(query).expect(200)).body).toMatchObject({ hasConflict: false });
});
