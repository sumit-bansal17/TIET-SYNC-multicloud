import React from 'react';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import App from '../../src/App.jsx';
import { account, request, server, url } from './setup.js';

function open(path, role) {
  window.history.replaceState({}, '', path);
  if (role) {
    window.localStorage.setItem('tiet_sync_token', 'fixture-token');
    window.localStorage.setItem('tiet_sync_academic_user', JSON.stringify(account(role)));
  }
  render(<App />);
  return userEvent.setup();
}

test.each([
  ['001', 'student', 'Sign In as Student', '/dashboard'],
  ['002', 'professor', 'Sign In to Faculty Desk', '/faculty/dashboard'],
  ['003', 'admin', 'Authenticate as Admin', '/admin/dashboard'],
])('TC-UI-%s successful %s login redirects to the role dashboard', async (_id, role, label, path) => {
  const login = vi.fn();
  server.use(http.post(url('/auth/login'), async ({ request }) => {
    login(await request.json());
    return HttpResponse.json({ user: account(role), token: 'fixture-token' });
  }));
  const user = open(`/auth/${role}-login`);
  await user.click(screen.getByRole('button', { name: label }));
  await waitFor(() => expect(window.location.pathname).toBe(path));
  expect(login).toHaveBeenCalledWith(expect.objectContaining({ email: expect.stringContaining('@demo.com'), password: 'demo123' }));
});

test('TC-UI-004 missing login email triggers native required validation', async () => {
  const user = open('/auth/student-login');
  const email = screen.getByTestId('login-email');
  await user.clear(email);
  expect(email.validity.valueMissing).toBe(true);
  expect(email.validationMessage).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Sign In as Student' }));
  expect(window.location.pathname).toBe('/auth/student-login');
});

test('TC-UI-005 login displays the backend error', async () => {
  server.use(http.post(url('/auth/login'), () => HttpResponse.json({ error: 'Invalid email or password' }, { status: 401 })));
  const user = open('/auth/student-login');
  await user.click(screen.getByRole('button', { name: 'Sign In as Student' }));
  expect(await screen.findByText('Invalid email or password')).toBeVisible();
});

test('TC-UI-006 a signed-in student is redirected away from admin pages', async () => {
  open('/admin/professors', 'student');
  await waitFor(() => expect(window.location.pathname).toBe('/dashboard'));
  expect(screen.queryByRole('heading', { name: 'Manage Professors' })).not.toBeInTheDocument();
});

test('TC-UI-007 faculty search and department chips filter results and render an empty state', async () => {
  const user = open('/professors', 'student');
  await screen.findByRole('heading', { name: 'Ada Faculty' });
  const search = screen.getByPlaceholderText(/search/i);
  await user.type(search, 'Zoe');
  expect(screen.getByRole('heading', { name: 'Zoe Faculty' })).toBeVisible();
  expect(screen.queryByRole('heading', { name: 'Ada Faculty' })).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'CSED' }));
  expect(await screen.findByText('No professors match your filters.')).toBeVisible();
  await user.clear(search);
  expect(screen.getByRole('heading', { name: 'Ada Faculty' })).toBeVisible();
});

test('TC-UI-008 directory announces loading then failed retrieval', async () => {
  let rejectDirectory;
  server.use(http.get(url('/professors'), () => new Promise((resolve) => {
    rejectDirectory = () => resolve(HttpResponse.json({ error: 'Fixture failure' }, { status: 503 }));
  })));
  open('/professors', 'student');
  expect(screen.getByRole('status')).toHaveTextContent('Loading faculty directory');
  await waitFor(() => expect(rejectDirectory).toBeTypeOf('function'));
  rejectDirectory();
  expect(await screen.findByRole('alert')).toHaveTextContent('Faculty directory is unavailable');
});

async function bookingForm() {
  const user = open('/professors', 'student');
  await screen.findByRole('heading', { name: 'Ada Faculty' });
  await user.click(screen.getAllByRole('button', { name: 'Request Meeting', exact: true })[0]);
  return user;
}

test('TC-UI-009 booking requires a reason and disables busy periods', async () => {
  server.use(http.get(url('/timetable/professors/:id/availability'), () => HttpResponse.json({
    professorId: 'professor', date: '2026-11-16', slots: [{ timeSlot: '8:00-8:50', status: 'BUSY', reason: 'Class: Algorithms' }],
  })));
  const user = await bookingForm();
  const reason = screen.getByPlaceholderText(/Detail the topics/);
  expect(reason).toBeRequired();
  expect(await screen.findByText('Class: Algorithms')).toBeVisible();
  expect(screen.getByRole('option', { name: '8:00-8:50' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Submit Meeting Request' })).toBeDisabled();
  await user.selectOptions(screen.getByTestId('booking-slot'), '8:50-9:40');
  expect(reason.validity.valueMissing).toBe(true);
});

test.each([['010', 'notes.txt', 1, /Invalid file type/], ['011', 'large.pdf', 10 * 1024 * 1024 + 1, /exceeds 10 MB/]])(
  'TC-UI-%s rejects attachment %s', async (_id, filename, size, message) => {
    await bookingForm();
    const user = userEvent.setup({ applyAccept: false });
    await user.upload(screen.getByTestId('booking-attachment'), new File([new Uint8Array(size)], filename));
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.getByRole('button', { name: 'Submit Meeting Request' })).toBeDisabled();
  },
);

test('TC-UI-012 submits multipart reason and attachment and updates My Requests', async () => {
  const submitted = vi.fn();
  server.use(http.post(url('/requests'), async ({ request: message }) => {
    const form = await message.formData();
    submitted({ reason: form.get('reason'), file: form.get('attachment')?.name });
    return HttpResponse.json(request, { status: 201 });
  }));
  const user = await bookingForm();
  await user.type(screen.getByPlaceholderText(/Detail the topics/), request.reason);
  await user.upload(screen.getByTestId('booking-attachment'), new File(['%PDF'], 'outline.pdf', { type: 'application/pdf' }));
  await user.click(screen.getByRole('button', { name: 'Submit Meeting Request' }));
  await waitFor(() => expect(submitted).toHaveBeenCalledWith({ reason: request.reason, file: 'outline.pdf' }));
  await user.click(screen.getByRole('link', { name: 'My Requests' }));
  expect(await within(screen.getByTestId('request-card')).findByText('pending')).toBeVisible();
});

test('TC-UI-013 My Requests shows an empty state', async () => {
  open('/requests', 'student');
  expect(await screen.findByText('No consultation requests found.')).toBeVisible();
});

test('TC-UI-014 professor sees accept and reject actions and can accept a request', async () => {
  server.use(
    http.get(url('/requests'), () => HttpResponse.json([request])),
    http.patch(url('/requests/:id/accept'), () => HttpResponse.json({ ...request, status: 'accepted' })),
  );
  const user = open('/requests', 'professor');
  const row = within(await screen.findByTestId('request-card'));
  expect(row.getByRole('button', { name: 'Reject with Remark' })).toBeVisible();
  await user.click(row.getByRole('button', { name: /Accept/ }));
  expect(await row.findByText('accepted')).toBeVisible();
});

test('TC-UI-015 notification bell renders the unread count and marks a notification read', async () => {
  server.use(
    http.get(url('/notifications/:id'), () => HttpResponse.json([
      { id: '1', userId: 'student', is_read: false, title: 'New message', message: 'Read this', createdAt: '2026-11-15T12:00:00Z' },
      { id: '2', userId: 'student', is_read: true, title: 'Old message', message: 'Already read', createdAt: '2026-11-15T12:00:00Z' },
    ])),
    http.patch(url('/notifications/1/read'), () => HttpResponse.json({ success: true })),
  );
  const user = open('/dashboard', 'student');
  const bell = screen.getByRole('button', { name: 'Notifications' });
  expect(await within(bell).findByText('1')).toBeVisible();
  await user.click(bell);
  await user.click(screen.getByText('New message'));
  expect(within(bell).queryByText('1')).not.toBeInTheDocument();
});

test('TC-UI-016 timetable cell opens its modal and supports add, edit and delete', async () => {
  const save = vi.fn();
  server.use(
    http.put(url('/timetable/me/cell'), async ({ request }) => {
      const body = await request.json();
      save(body);
      return HttpResponse.json({ ...body, id: 'class-one' });
    }),
    http.delete(url('/timetables/entry/:id'), () => HttpResponse.json({ success: true })),
  );
  const user = open('/workspace', 'student');
  const cell = screen.getByTestId('timetable-Monday-0');
  await user.click(cell);
  const subject = screen.getByPlaceholderText(/Operating Systems/);
  await user.type(subject, 'Linear Algebra');
  await user.click(screen.getByRole('button', { name: 'Save Slot' }));
  expect(await within(cell).findByText('Linear Algebra')).toBeVisible();
  await user.click(cell);
  const editedSubject = screen.getByPlaceholderText(/Operating Systems/);
  await user.clear(editedSubject);
  await user.type(editedSubject, 'Statistics');
  await user.click(screen.getByRole('button', { name: 'Save Slot' }));
  expect(await within(cell).findByText('Statistics')).toBeVisible();
  expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'class-one', subject: 'Statistics' }));
  await user.click(cell);
  await user.click(screen.getByRole('button', { name: 'Delete Block' }));
  await waitFor(() => expect(within(cell).queryByText('Statistics')).not.toBeInTheDocument());
});

test('TC-UI-017 admin classroom table adds, edits, and confirms deletion', async () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  const room = { id: 'room', name: 'Engineering Lab', code: 'E100', block: 'B', floor: 'Ground', capacity: 60, type: 'LAB' };
  server.use(
    http.post(url('/admin/classrooms'), () => HttpResponse.json(room, { status: 201 })),
    http.put(url('/admin/classrooms/room'), async ({ request }) => HttpResponse.json({ ...room, ...await request.json() })),
    http.delete(url('/admin/classrooms/room'), () => HttpResponse.json({ success: true })),
  );
  const user = open('/admin/classrooms', 'admin');
  await user.click(screen.getByRole('button', { name: /Add Classroom/ }));
  await user.type(screen.getByPlaceholderText('e.g. Lecture Theatre 105'), room.name);
  await user.click(screen.getByRole('button', { name: 'Save Room' }));
  expect(await screen.findByRole('row', { name: /Engineering Lab/ })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Edit' }));
  const name = screen.getByPlaceholderText('e.g. Lecture Theatre 105');
  await user.clear(name);
  await user.type(name, 'Room 2');
  await user.click(screen.getByRole('button', { name: 'Save Changes' }));
  expect(await screen.findByRole('row', { name: /Room 2/ })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Delete' }));
  expect(confirm).toHaveBeenCalled();
  expect(screen.getByRole('row', { name: /Room 2/ })).toBeVisible();
  confirm.mockReturnValue(true);
  await user.click(screen.getByRole('button', { name: 'Delete' }));
  await waitFor(() => expect(screen.queryByRole('row', { name: /Room 2/ })).not.toBeInTheDocument());
});
