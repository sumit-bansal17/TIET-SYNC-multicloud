import { expect, test } from 'vitest';
import { api, prisma, token } from '../helpers/api.js';
import { MONDAY } from '../helpers/environment.js';
import { timetable } from '../helpers/fixtures.js';

test.each([
  ['001', '/professors', ['professor', 'other-professor']],
  ['002', '/professors?search=Ada', ['professor']],
  ['003', '/professors?department=ECED', ['other-professor']],
  ['004', '/professors?sort=name_desc', ['other-professor', 'professor']],
  ['005', '/classrooms', ['lab', 'hall']],
  ['006', '/classrooms?search=Alpha', ['hall']],
  ['007', '/classrooms?block=A&type=lab', ['lab']],
  ['008', '/classrooms?sort=capacity_desc', ['hall', 'lab']],
] as const)('TC-DIR-%s lists %s in the expected order', async (_id, path, expected) => {
  const result = await api.get('/api' + path).expect(200);
  expect(result.body.map((record: { id: string }) => record.id)).toEqual(expected);
  expect(JSON.stringify(result.body)).not.toContain('passwordHash');
});

test.each([['009', 'professors', 'professor'], ['010', 'classrooms', 'lab']])(
  'TC-DIR-%s fetches %s detail and reports unknown IDs', async (_id, path, key) => {
    expect((await api.get(`/api/${path}/${key}`).expect(200)).body).toMatchObject({ id: key, name: expect.any(String) });
    expect((await api.get(`/api/${path}/missing`).expect(404)).body.error).toMatch(/not found/i);
  },
);

test('TC-DIR-011 requires authentication and admin privileges for classroom writes', async () => {
  const write = () => api.post('/api/classrooms').send({ name: 'Private room' });
  expect((await write().expect(401)).body.error).toMatch(/Authentication required/);
  expect((await write().auth(token('student'), { type: 'bearer' }).expect(403)).body.error).toMatch(/Access denied/);
});

test('TC-DIR-012 returns busy classes and free periods for a professor date', async () => {
  await timetable(prisma);
  const path = '/api/professors/professor/availability';
  const authorized = () => api.get(path).auth(token('student'), { type: 'bearer' });
  expect((await api.get(path).query({ date: MONDAY }).expect(401)).body.error).toMatch(/Authentication required/);
  expect((await authorized().expect(400)).body.error).toMatch(/date/);
  const result = await authorized().query({ date: MONDAY }).expect(200);
  expect(result.body).toMatchObject({ professorId: 'professor', dayName: 'Monday', isBlocked: false });
  expect(result.body.slots[2]).toMatchObject({ status: 'BUSY', reason: 'Class: Algorithms' });
  expect(result.body.slots[1].status).toBe('FREE');
});

test('TC-DIR-013 professor can edit own profile and student cannot', async () => {
  const edit = (role: 'student' | 'professor') => api.patch('/api/professors/me').auth(token(role), { type: 'bearer' });
  expect((await edit('student').send({ bio: 'Updated bio' }).expect(403)).body.error).toMatch(/Access denied/);
  expect((await edit('professor').send({ bio: 9 }).expect(400)).body.error).toMatch(/bio/);
  expect(JSON.stringify((await edit('professor').send({ bio: 'Updated bio' }).expect(200)).body)).toContain('Updated bio');
});
