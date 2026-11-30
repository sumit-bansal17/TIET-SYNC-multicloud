import { expect, test } from 'vitest';
import { api, prisma, token } from '../helpers/api.js';
import { PDF } from '../helpers/fixtures.js';

const auth = (owner: 'student' | 'other' = 'student') => ({ Authorization: `Bearer ${token(owner)}` });

test.each([
  ['001', 'notes', { title: 'Outline', content: 'Draft' }, { content: 'Edited' }],
  ['002', 'tasks', { label: 'Read chapter' }, { done: true }],
  ['003', 'links', { title: 'Syllabus', url: 'https://example.test/syllabus' }, null],
] as const)('TC-WS-%s manages owned %s and rejects cross-owner changes', async (_id, group, data, update) => {
  const created = await api.post(`/api/workspace/student/${group}`).set(auth()).send(data).expect(201);
  expect(created.body).toMatchObject({ id: expect.any(String), ownerId: 'student', ...data });
  const summary = await api.get('/api/workspace/student').set(auth()).expect(200);
  expect(summary.body[group]).toContainEqual(expect.objectContaining({ id: created.body.id, ...data }));
  const route = `/api/workspace/${group}/${created.body.id}`;
  expect((await api.delete(route).set(auth('other')).expect(403)).body.error).toBe('Forbidden');
  if (update) {
    expect((await api.patch(route).set(auth()).send(update).expect(200)).body).toMatchObject(update);
  }
  expect((await api.delete(route).set(auth()).expect(200)).body.success).toBe(true);
});

test('TC-WS-004 uploads, downloads, and deletes a PDF in the workspace', async () => {
  const uploaded = await api.post('/api/workspace/student/files').set(auth()).attach('file', PDF, 'outline.pdf').expect(201);
  expect(uploaded.body).toMatchObject({ name: 'outline.pdf', ownerId: 'student' });
  const route = '/api/workspace/files/' + uploaded.body.id;
  const file = await api.get(route + '/download').set(auth()).expect(200);
  expect(file.body).toEqual(PDF);
  expect((await api.get(route + '/download').set(auth('other')).expect(403)).body.error).toMatch(/Not authorized/);
  expect((await api.delete(route).set(auth()).expect(200)).body.success).toBe(true);
  expect((await api.get(route + '/download').set(auth()).expect(404)).body.error).toMatch(/File not found/);
});

test('TC-WS-005 exact 20 MiB payload quota excludes multipart overhead', async () => {
  const maxBytes = 20 * 1024 * 1024;
  await prisma.fileUpload.createMany({ data: [1, 2].map((i) => ({
    ownerId: 'student', fileName: 'existing.pdf', url: '/fixture/' + i, mimeType: 'application/pdf',
    sizeBytes: maxBytes / 2 - (i === 2 ? PDF.length : 0),
  })) });
  const upload = () => api.post('/api/workspace/student/files').set(auth()).attach('file', PDF, 'outline.pdf');
  expect((await upload().expect(201)).body.name).toBe('outline.pdf');
  expect((await upload().expect(400)).body).toMatchObject({ error: expect.stringMatching(/quota exceeded/i), maxBytes, usedBytes: maxBytes });
  expect((await api.get('/api/workspace/storage-used').set(auth()).expect(200)).body).toMatchObject({ usedBytes: maxBytes, percent: 100 });
});

test('TC-WS-006 denies anonymous and cross-owner workspace reads', async () => {
  expect((await api.get('/api/workspace/student').expect(401)).body.error).toMatch(/Authentication required/);
  expect((await api.get('/api/workspace/student').set(auth('other')).expect(403)).body.error).toMatch(/own workspace/);
});

test('TC-WS-007 missing file and cross-owner uploads are rejected', async () => {
  expect((await api.post('/api/workspace/student/files').set(auth()).send({}).expect(400)).body.error).toBe('No file uploaded');
  const denied = await api.post('/api/workspace/other/files').set(auth()).attach('file', PDF, 'outline.pdf').expect(403);
  expect(denied.body.error).toBe('Forbidden');
  expect(await prisma.fileUpload.count()).toBe(0);
});
