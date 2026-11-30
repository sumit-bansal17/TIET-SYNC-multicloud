import { expect, test, vi } from 'vitest';
import { api, prisma, token } from '../helpers/api.js';
import { NOW } from '../helpers/environment.js';
import { meeting, type Account } from '../helpers/fixtures.js';

const auth = (account: Account) => ({ Authorization: `Bearer ${token(account)}` });

test.each([
  ['001', 'student', { date: NOW.slice(0, 10), pendingTasks: [], activeRequests: expect.any(Array) }],
  ['002', 'professor', { date: NOW.slice(0, 10), pendingRequestsCount: 1, todayMeetings: [] }],
  ['003', 'admin', { totals: { students: 2, professors: 2, classrooms: 2, departments: 2 }, requestsByStatus: { pending: 1 } }],
] as const)('TC-DASH-%s returns a role-specific %s dashboard', async (_id, role, expected) => {
  await meeting(prisma);
  const path = '/api/dashboard/' + role;
  expect((await api.get(path).set(auth(role)).expect(200)).body).toMatchObject(expected);
  expect((await api.get(path).expect(401)).body.error).toMatch(/Authentication required/);
  expect((await api.get(path).set(auth(role === 'student' ? 'professor' : 'student')).expect(403)).body.error).toMatch(/Access denied/);
});

test('TC-NOTIF-001 lists unread entries and marks one and then all as read', async () => {
  const first = await prisma.notification.create({ data: { userId: 'student', message: 'First' } });
  await prisma.notification.create({ data: { userId: 'student', message: 'Second' } });
  const list = () => api.get('/api/notifications').set(auth('student')).expect(200);
  expect((await list()).body.filter((n: { isRead: boolean }) => !n.isRead)).toHaveLength(2);
  expect((await api.patch('/api/notifications/' + first.id + '/read').set(auth('student')).expect(200)).body).toEqual({ success: true });
  expect((await list()).body.filter((n: { isRead: boolean }) => !n.isRead)).toHaveLength(1);
  expect((await api.post('/api/notifications/read-all').set(auth('student')).expect(200)).body).toEqual({ success: true });
  expect((await list()).body.every((n: { isRead: boolean }) => n.isRead)).toBe(true);
});

test('TC-NOTIF-002 restricts compatibility notification endpoints to their owner', async () => {
  const entry = await prisma.notification.create({ data: { userId: 'student', message: 'Private' } });
  expect((await api.get('/api/notifications/student').expect(401)).body.error).toMatch(/Authentication required/);
  expect((await api.get('/api/notifications/student').set(auth('other')).expect(403)).body.error).toBe('Forbidden');
  expect((await api.post('/api/notifications/student/read-all').set(auth('other')).expect(403)).body.error).toBe('Forbidden');
  expect((await api.patch('/api/notifications/' + entry.id + '/read').set(auth('other')).expect(404)).body.error).toBe('Notification not found');
  expect((await prisma.notification.findUnique({ where: { id: entry.id } }))?.isRead).toBe(false);
});

test('TC-RES-001 publishes, searches and deletes a resource with role and ownership checks', async () => {
  const path = '/api/resources';
  const item = { title: 'Study guide', url: 'https://example.test/guide', category: 'Guide' };
  expect((await api.post(path).send(item).expect(401)).body.error).toMatch(/Authentication required/);
  expect((await api.post(path).set(auth('student')).send(item).expect(403)).body.error).toMatch(/Access denied/);
  expect((await api.post(path).set(auth('professor')).send({ title: '' }).expect(400)).body.error).toMatch(/title/);
  const created = await api.post(path).set(auth('professor')).send(item).expect(201);
  expect(created.body).toMatchObject({ ...item, uploadedById: 'professor' });
  expect((await api.get(path).query({ search: 'Study' }).expect(200)).body).toContainEqual(expect.objectContaining(item));
  expect((await api.delete(path + '/' + created.body.id).set(auth('otherProfessor')).expect(403)).body.error).toBe('Forbidden');
  expect((await api.delete(path + '/' + created.body.id).set(auth('professor')).expect(200)).body.success).toBe(true);
});

test('TC-OPS-001 health and readiness use the fixed clock and real database', async () => {
  expect((await api.get('/api/health').expect(200)).body).toMatchObject({ status: 'ok', timestamp: new Date(NOW).toISOString() });
  expect((await api.get('/api/ready').expect(200)).body).toMatchObject({ status: 'ready', database: 'connected', timestamp: new Date(NOW).toISOString() });
});

test('TC-SEC-001 treats punctuation in directory input as a literal search', async () => {
  const res = await api.get('/api/professors').query({ search: "O'Neil; (test)" }).expect(200);
  expect(res.body).toEqual([]);
  expect((await api.get('/api/professors').expect(200)).body).toHaveLength(2);
});

test('TC-SEC-002 rejects an oversized JSON request with a structured 413', async () => {
  const response = await api.post('/api/auth/register').send({ value: 'x'.repeat(15 * 1024 * 1024) }).expect(413);
  expect(response.body).toEqual({ error: 'request entity too large' });
});

test('TC-SEC-003 rejects non-JSON login bodies', async () => {
  const response = await api.post('/api/auth/login').type('text/plain').send('not JSON').expect(400);
  expect(response.body.error).toMatch(/Validation error/);
});

test('TC-SEC-004 emits Helmet security headers', async () => {
  const response = await api.get('/api/health').expect(200);
  expect(response.body.status).toBe('ok');
  expect(response.headers).toMatchObject({ 'x-content-type-options': 'nosniff', 'x-frame-options': 'SAMEORIGIN', 'referrer-policy': 'no-referrer' });
  expect(response.headers).not.toHaveProperty('x-powered-by');
});

test('TC-SEC-005 throttles repeated login attempts in production mode', async () => {
  vi.stubEnv('NODE_ENV', 'production');
  try {
    const login = () => api.post('/api/auth/login').set('X-Forwarded-For', '127.0.0.2').send({});
    for (let i = 0; i < 30; i++) expect((await login().expect(400)).body.error).toMatch(/Validation/);
    expect((await login().expect(429)).body).toEqual({ error: 'Too many login attempts. Please try again later.' });
  } finally {
    vi.unstubAllEnvs();
  }
});

test('TC-SEC-006 readiness hides database diagnostics in production', async () => {
  const { config } = await import('../../../server/src/config.js');
  const previous = config.nodeEnv;
  config.nodeEnv = 'production';
  const query = vi.spyOn(prisma, '$queryRaw').mockRejectedValueOnce(new Error('Internal fixture stack details'));
  try {
    const result = await api.get('/api/ready').expect(503);
    expect(result.body).toEqual({ status: 'unready', database: 'disconnected', error: 'Database unavailable' });
  } finally {
    query.mockRestore();
    config.nodeEnv = previous;
  }
});

test('TC-SEC-007 public registration errors omit Prisma diagnostic text', async () => {
  const lookup = vi.spyOn(prisma.user, 'findUnique').mockRejectedValueOnce(new Error('fixture stack and query details'));
  try {
    const response = await api.post('/api/auth/register').send({
      name: 'Fixture Student', email: 'new@thapar.edu', password: 'Fixture!123',
    }).expect(500);
    expect(response.body).toEqual({ error: 'Internal server error during registration' });
  } finally {
    lookup.mockRestore();
  }
});
