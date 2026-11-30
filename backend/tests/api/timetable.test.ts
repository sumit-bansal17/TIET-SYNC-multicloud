import { expect, test } from 'vitest';
import { api, prisma, token } from '../helpers/api.js';
import { MONDAY } from '../helpers/environment.js';
import { timetable } from '../helpers/fixtures.js';

const bearer = (account: 'student' | 'professor' | 'other') => ({ Authorization: `Bearer ${token(account)}` });

test('TC-TIME-001 adds, edits, lists and removes a personal timetable cell', async () => {
  const edit = (subject: string, id?: string) => api.put('/api/timetable/me/cell').set(bearer('student'))
    .send({ id, day: 'Monday', periodIndex: 1, subject });
  const created = await edit('Discrete math').expect(200);
  expect(created.body).toMatchObject({ ownerId: 'student', dayName: 'Monday', periodIndex: 1, subject: 'Discrete math' });
  const changed = await edit('Advanced math', created.body.id).expect(200);
  expect(changed.body).toMatchObject({ id: created.body.id, subject: 'Advanced math' });
  const list = await api.get('/api/timetable/me').set(bearer('student')).expect(200);
  expect(list.body.entries).toEqual([expect.objectContaining({ id: created.body.id, subject: 'Advanced math' })]);
  const removed = await api.delete(`/api/timetable/me/cell/${created.body.id}`).set(bearer('student')).expect(200);
  expect(removed.body).toMatchObject({ success: true });
  expect((await api.get('/api/timetable/me').set(bearer('student')).expect(200)).body.entries).toEqual([]);
});

test('TC-TIME-002 CSV import replaces an existing timetable', async () => {
  await timetable(prisma, { ownerId: 'student', subject: 'Old class' });
  const imported = await api.post('/api/timetable/me/import').set(bearer('student'))
    .send({ csvData: 'Day,PeriodIndex,Subject,Room\nMonday,0,Data Structures,A101\nSunday,12,Lab,B201' }).expect(200);
  expect(imported.body).toMatchObject({ count: 2, success: true, entries: [
    { subject: 'Data Structures', ownerId: 'student', dayIndex: 0 }, { subject: 'Lab', dayIndex: 6 },
  ] });
  expect(await prisma.timetableEntry.count({ where: { ownerId: 'student' } })).toBe(2);
});

test('TC-TIME-003 private student timetable denies peers and faculty schedule is visible to signed-in students', async () => {
  await timetable(prisma);
  expect((await api.get('/api/timetables/student').set(bearer('other')).expect(403)).body.error).toMatch(/private/);
  expect((await api.get('/api/timetables/professor').set(bearer('student')).expect(200)).body.entries)
    .toEqual([expect.objectContaining({ subject: 'Algorithms' })]);
  expect((await api.get('/api/professors/professor/timetable').expect(401)).body.error).toMatch(/Authentication required/);
});

test('TC-TIME-004 rejects malformed timetable updates and cross-owner edits', async () => {
  const cell = await timetable(prisma, { ownerId: 'other' });
  const edit = () => api.put('/api/timetable/me/cell').set(bearer('student'));
  expect((await edit().send({ day: 0, periodIndex: 2, subject: '' }).expect(400)).body.error).toMatch(/Subject/);
  expect((await edit().send({ id: cell.id, day: 0, periodIndex: 2, subject: 'Unauthorized edit' }).expect(403)).body.error).toEqual(expect.any(String));
});

test('TC-TIME-005 professor manages office hours and blocked date affects availability', async () => {
  const office = await api.post('/api/timetable/office-hours').set(bearer('professor'))
    .send({ day: 1, startTime: '10:00', endTime: '11:00' }).expect(201);
  expect(office.body).toMatchObject({ startTime: '10:00', endTime: '11:00' });
  const blocked = await api.post('/api/timetable/blocked-dates').set(bearer('professor'))
    .send({ date: MONDAY, reason: 'Conference' }).expect(201);
  expect(blocked.body).toMatchObject({ date: MONDAY, reason: 'Conference' });
  const result = await api.get('/api/professors/professor/availability').set(bearer('student')).query({ date: MONDAY }).expect(200);
  expect(result.body).toMatchObject({ isBlocked: true, blockReason: 'Conference' });
  expect(result.body.slots.every((slot: { status: string }) => slot.status === 'BUSY')).toBe(true);
  expect((await api.delete('/api/timetable/blocked-dates/' + blocked.body.id).set(bearer('professor')).expect(200)).body.success).toBe(true);
});

test('TC-TIME-006 students cannot change faculty availability settings', async () => {
  const res = await api.post('/api/timetable/office-hours').set(bearer('student')).send({ day: 0 }).expect(403);
  expect(res.body.error).toMatch(/Access denied/);
});

test('TC-TIME-007 only the faculty owner can modify or remove availability records', async () => {
  const other = { Authorization: `Bearer ${token('otherProfessor')}` };
  const office = await prisma.officeHour.findFirstOrThrow({ where: { professorId: 'profile-professor' } });
  const blocked = await prisma.blockedDate.create({ data: { professorId: 'profile-professor', date: MONDAY, reason: 'Conference' } });
  for (const [url, update, expected] of [
    ['/api/timetable/office-hours/' + office.id, { endTime: '14:00' }, { endTime: '14:00' }],
    ['/api/timetable/blocked-dates/' + blocked.id, { reason: 'Meeting' }, { reason: 'Meeting' }],
  ] as const) {
    expect((await api.put(url).set(other).send(update).expect(403)).body.error).toBe('Forbidden');
    expect((await api.delete(url).set(bearer('student')).expect(403)).body.error).toMatch(/Access denied/);
    expect((await api.delete(url).set(other).expect(403)).body.error).toBe('Forbidden');
    expect((await api.put(url).set(bearer('professor')).send(update).expect(200)).body).toMatchObject(expected);
    expect((await api.delete(url).set(bearer('professor')).expect(200)).body.success).toBe(true);
  }
});
