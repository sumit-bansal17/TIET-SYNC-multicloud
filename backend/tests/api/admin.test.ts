import { expect, test } from 'vitest';
import { api, prisma, token } from '../helpers/api.js';
import { meeting } from '../helpers/fixtures.js';

const admin = () => ({ Authorization: `Bearer ${token('admin')}` });

const routes = [
  ['get','students'], ['post','students'], ['put','students/student'], ['patch','students/student'],
  ['delete','students/student'], ['post','students/import'], ['post','students/student/reset-password'],
  ['get','professors'], ['post','professors'], ['put','professors/professor'], ['patch','professors/professor'],
  ['delete','professors/professor'], ['get','classrooms'], ['post','classrooms'], ['put','classrooms/lab'],
  ['patch','classrooms/lab'], ['delete','classrooms/lab'], ['get','departments'], ['post','departments'],
  ['put','departments/cs'], ['patch','departments/cs'], ['delete','departments/cs'], ['get','requests'],
  ['patch','requests/example/override-cancel'], ['get','timetables/student'], ['put','timetables/student'],
  ['get','audit-logs'], ['post','system/reset'],
] as const;

test.each(routes.map(([method, path], i) => [String(i + 1).padStart(3, '0'), method, path] as const))(
  'TC-ADMIN-%s %s %s rejects anonymous, student and professor access', async (_id, method, path) => {
    const request = () => api[method]('/api/admin/' + path);
    expect((await request().expect(401)).body.error).toMatch(/Authentication required/);
    for (const role of ['student', 'professor'] as const) {
      const res = await request().auth(token(role), { type: 'bearer' }).expect(403);
      expect(res.body.error).toMatch(/Requires one of roles: \[ADMIN\]/);
    }
  },
);

test.each([
  ['029', 'students', 'STUDENT', { name: 'New Student', email: 'newstudent@thapar.edu', rollNo: 'NEW2' }],
  ['030', 'professors', 'PROFESSOR', { name: 'New Professor', email: 'newprof@thapar.edu', teacherCode: 'NEWPROF', department: 'CSED' }],
] as const)('TC-ADMIN-%s administrator adds, updates and deletes %s', async (_id, route, role, data) => {
  const base = '/api/admin/' + route;
  expect((await api.post(base).set(admin()).send({}).expect(400)).body.error).toMatch(/required/);
  const added = await api.post(base).set(admin()).send(data).expect(201);
  expect(added.body).toMatchObject({ name: data.name, email: data.email, role: role.toLowerCase() });
  expect(added.body).not.toHaveProperty('passwordHash');
  const path = base + '/' + added.body.id;
  const updated = await api.put(path).set(admin()).send({ name: 'Updated Name' }).expect(200);
  expect(updated.body).toMatchObject({ name: 'Updated Name' });
  const removed = await api.delete(path).set(admin()).expect(200);
  expect(removed.body).toMatchObject({ success: true, mode: 'hard-deleted' });
  expect(await prisma.user.findUnique({ where: { id: added.body.id } })).toBeNull();
});

test.each([['031','students','student'], ['032','professors','professor']])(
  'TC-ADMIN-%s removal of %s preserves meeting history', async (_id, group, account) => {
    const request = await meeting(prisma);
    const res = await api.delete('/api/admin/' + group + '/' + account).set(admin()).expect(200);
    expect(res.body).toMatchObject({ success: true, mode: 'soft-deleted' });
    expect((await prisma.user.findUnique({ where: { id: account } }))?.status).toBe('INACTIVE');
    expect(await prisma.meetingRequest.findUnique({ where: { id: request.id } })).not.toBeNull();
  },
);

test.each([
  ['033', 'classrooms', { name: 'New Room', code: 'C201', block: 'C', capacity: 60 }],
  ['034', 'departments', { name: 'Humanities', code: 'HUM' }],
] as const)('TC-ADMIN-%s administers %s CRUD', async (_id, group, data) => {
  const path = '/api/admin/' + group;
  const added = await api.post(path).set(admin()).send(data).expect(201);
  expect(added.body).toMatchObject({ name: data.name });
  expect((await api.get(path).set(admin()).expect(200)).body).toContainEqual(expect.objectContaining({ id: added.body.id }));
  const resource = path + '/' + added.body.id;
  expect((await api.put(resource).set(admin()).send({ name: 'Updated Name' }).expect(200)).body.name).toBe('Updated Name');
  expect((await api.delete(resource).set(admin()).expect(200)).body.success).toBe(true);
});

test('TC-ADMIN-035 administrator reads all requests and the persisted audit log', async () => {
  const req = await meeting(prisma);
  await prisma.auditLog.create({ data: { action: 'FIXTURE_ACTION', entity: 'MeetingRequest', entityId: req.id, details: 'Fixture entry' } });
  const requests = await api.get('/api/admin/requests').set(admin()).expect(200);
  expect(JSON.stringify(requests.body)).toContain(req.id);
  expect((await api.get('/api/admin/audit-logs').set(admin()).expect(200)).body)
    .toEqual([expect.objectContaining({ action: 'FIXTURE_ACTION', entityId: req.id })]);
});

test('TC-ADMIN-036 batch-imports students and leaves duplicates unchanged', async () => {
  const csvData = 'Name,Email,RollNo,Branch\nImported Account,imported@thapar.edu,IMP1,Computing\nDuplicate Account,sam@thapar.edu,IMP2,Computing';
  const path = '/api/admin/students/import';
  expect((await api.post(path).set(admin()).send({}).expect(400)).body.error).toEqual(expect.any(String));
  const uploaded = await api.post(path).set(admin()).send({ csvData }).expect(200);
  expect(uploaded.body).toMatchObject({ count: 1, students: [{ name: 'Imported Account', email: 'imported@thapar.edu' }] });
  expect((await prisma.user.findUnique({ where: { id: 'student' } }))?.name).toBe('Sam Student');
  expect(await prisma.auditLog.findFirst({ where: { action: 'STUDENTS_CSV_IMPORT' } })).not.toBeNull();
});

test('TC-ADMIN-037 administrator replaces and retrieves a user timetable', async () => {
  const route = '/api/admin/timetables/student';
  expect((await api.put(route).set(admin()).send({}).expect(400)).body.error).toMatch(/entries array/);
  const result = await api.put(route).set(admin()).send({ entries: [{ day: 'Wednesday', periodIndex: 3, subject: 'Physics' }] }).expect(200);
  expect(result.body).toMatchObject({ success: true, count: 1, entries: [{ ownerId: 'student', subject: 'Physics', day: 2 }] });
  const list = await api.get(route).set(admin()).expect(200);
  expect(list.body).toMatchObject({ userId: 'student', entries: [{ subject: 'Physics' }] });
});
