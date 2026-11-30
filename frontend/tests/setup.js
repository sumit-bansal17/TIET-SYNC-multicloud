import '@testing-library/jest-dom/vitest';
import { File } from 'node:buffer';
import { cleanup } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, vi } from 'vitest';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';

const url = (path) => 'http://localhost:3000/api' + path;
export const professors = [
  { id: 'professor', name: 'Ada Faculty', profile: { department: 'CSED', teacherCode: 'TCH1', officeLocation: 'C-314' } },
  { id: 'other-professor', name: 'Zoe Faculty', profile: { department: 'Physics', teacherCode: 'TCH2' } },
];
export const account = (role = 'student') => ({ id: role, role, name: 'Fixture ' + role, email: role + '@thapar.edu', profile: {} });
export const timetable = (entries = []) => ({ entries });
export const request = { id: 'request', studentId: 'student', professorId: 'professor', studentName: 'Sam Student',
  professorName: 'Ada Faculty', reason: 'Discuss capstone', date: '2026-11-16', timeSlot: '8:00-8:50', status: 'pending', type: 'Doubt' };

export const server = setupServer(
  http.get(url('/classrooms'), () => HttpResponse.json([])),
  http.get(url('/professors'), () => HttpResponse.json(professors)),
  http.get(url('/students'), () => HttpResponse.json([])),
  http.get(url('/admin/students'), () => HttpResponse.json([])),
  http.get(url('/departments'), () => HttpResponse.json([])),
  http.get(url('/audit-logs'), () => HttpResponse.json([])),
  http.get(url('/requests'), () => HttpResponse.json([])),
  http.get(url('/timetables/:id'), () => HttpResponse.json(timetable())),
  http.get(url('/workspace/:id'), () => HttpResponse.json({ tasks: [], notes: [], links: [], files: [] })),
  http.get(url('/notifications/:id'), () => HttpResponse.json([])),
  http.get(url('/timetable/professors/:id/availability'), ({ params, request }) => HttpResponse.json({
    professorId: params.id, date: new URL(request.url).searchParams.get('date'), slots: [],
  })),
);

export { url };
beforeAll(async () => {
  // Fetch uses Node's multipart encoder, which expects the matching WHATWG constructors.
  const nativeBody = new Response('fixture=1', { headers: { 'content-type': 'application/x-www-form-urlencoded' } });
  vi.stubGlobal('FormData', (await nativeBody.formData()).constructor);
  vi.stubGlobal('File', File);
  vi.stubGlobal('localStorage', globalThis.jsdom.window.localStorage);
  server.listen({ onUnhandledRequest: 'error' });
});
beforeEach(() => {
  window.localStorage.clear();
  vi.setSystemTime(new Date('2026-11-15T12:00:00Z'));
  vi.spyOn(window, 'alert').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  server.resetHandlers();
  vi.restoreAllMocks();
  vi.useRealTimers();
  window.history.replaceState({}, '', '/');
});
afterAll(() => { server.close(); vi.unstubAllGlobals(); });
