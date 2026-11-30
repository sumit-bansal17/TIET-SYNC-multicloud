import { expect, test } from 'vitest';
import { api, loginAs, token } from '../helpers/api.js';
import { PASSWORD, users } from '../helpers/fixtures.js';

const registration = { name: 'New Student', email: 'new@thapar.edu', password: PASSWORD, profile: { rollNo: 'NEW1' } };

test('TC-AUTH-001 registers a student and issues a private session', async () => {
  const res = await api.post('/api/auth/register').send(registration).expect(201);
  expect(res.body).toMatchObject({ token: expect.any(String), user: { email: registration.email, role: 'student' } });
  expect(res.body.user).not.toHaveProperty('passwordHash');
  expect(res.headers['set-cookie'][0]).toMatch(/HttpOnly/);
});

test.each([
  ['002', { email: 'new@example.com' }, 400],
  ['003', { password: 'short' }, 400],
  ['004', { email: users.student.email.toUpperCase() }, 409],
  ['005', { role: 'ADMIN' }, 400],
  ['006', { email: 'new@thapar.edu.example.com' }, 400],
])('TC-AUTH-%s rejects invalid registration', async (_id, overrides, status) => {
  const res = await api.post('/api/auth/register').send({ ...registration, ...overrides }).expect(status);
  expect(res.body).toEqual(expect.objectContaining({ error: expect.any(String) }));
});

test.each([['007', 'student'], ['008', 'professor'], ['009', 'admin']] as const)(
  'TC-AUTH-%s logs in and reads the %s account', async (_id, role) => {
    const login = await loginAs(role);
    expect(login.status).toBe(200);
    expect(login.body).toMatchObject({ user: { id: users[role].id, role }, token: expect.any(String) });
    expect(login.body.user).not.toHaveProperty('passwordHash');
    const me = await api.get('/api/auth/me').set('Cookie', login.headers['set-cookie']).expect(200);
    expect(me.body).toMatchObject({ id: users[role].id, role });
    expect(me.body).not.toHaveProperty('passwordHash');
  },
);

test.each([['010', 'student'], ['011', 'professor'], ['012', 'admin']] as const)(
  'TC-AUTH-%s rejects a wrong password for %s', async (_id, role) => {
    const res = await api.post('/api/auth/login').send({ email: users[role].email, password: 'wrong' }).expect(401);
    expect(res.body).toEqual({ error: 'Invalid email or password' });
  },
);

test('TC-AUTH-013 logout clears the session cookie', async () => {
  const res = await api.post('/api/auth/logout').expect(200);
  expect(res.body).toMatchObject({ success: true });
  expect(res.headers['set-cookie'][0]).toMatch(/tiet_sync_test_token=;/);
});

test.each([
  ['014', 'missing', () => ''],
  ['015', 'expired', () => token('student', -1)],
  ['016', 'invalid', () => 'invalid.token.value'],
  ['017', 'tampered', () => token('student').replace(/\.[^.]+$/, '.invalidsignature')],
])('TC-AUTH-%s rejects a %s token', async (_id, _reason, makeToken) => {
  const req = api.get('/api/auth/me');
  const value = makeToken();
  if (value) req.auth(value, { type: 'bearer' });
  const res = await req.expect(401);
  expect(res.body.error).toMatch(/Authentication required|Invalid or expired/);
});

test('TC-AUTH-018 password change invalidates the previous password', async () => {
  const updated = await api.patch('/api/auth/change-password').auth(token('student'), { type: 'bearer' })
    .send({ oldPassword: PASSWORD, newPassword: 'Updated!123' }).expect(200);
  expect(updated.body).toMatchObject({ success: true });
  expect((await loginAs('student')).status).toBe(401);
  const login = await api.post('/api/auth/login').send({ email: users.student.email, password: 'Updated!123' }).expect(200);
  expect(login.body.user.email).toBe(users.student.email);
});
