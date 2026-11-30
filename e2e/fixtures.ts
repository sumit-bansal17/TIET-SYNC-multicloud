import { expect, test as base, type Page } from '@playwright/test';
import { NOW, TEST_API_PORT, TEST_WEB_PORT } from '../backend/tests/helpers/environment.js';
import { PASSWORD, users } from '../backend/tests/helpers/fixtures.js';

const webOrigin = `http://127.0.0.1:${TEST_WEB_PORT}`;

export const test = base.extend<{ scenario: 'empty' | 'pending' | 'double' | 'notification' }>({
  scenario: ['empty', { option: true }],
  page: async ({ page, request, scenario }, use) => {
    const reset = await request.post(`http://127.0.0.1:${TEST_API_PORT}/__test/reset/${scenario}`, {
      headers: { 'x-test-control': 'tiet-sync-playwright' },
    });
    expect(reset.status()).toBe(204);
    await page.context().route('**/*', (route) => new URL(route.request().url()).origin === webOrigin
      ? route.continue()
      : route.abort());
    await page.clock.setFixedTime(new Date(NOW));
    await use(page);
  },
});

const landing = { student: '/dashboard', professor: '/faculty/dashboard', admin: '/admin/dashboard' };
const submit = { student: 'Sign In as Student', professor: 'Sign In to Faculty Desk', admin: 'Authenticate as Admin' };

export async function login(page: Page, role: keyof typeof landing) {
  await page.goto(`/auth/${role}-login`);
  await page.getByTestId('login-email').fill(users[role].email);
  await page.getByTestId('login-password').fill(PASSWORD);
  await page.getByRole('button', { name: submit[role] }).click();
  await expect(page).toHaveURL(webOrigin + landing[role]);
}

export async function openFacultyBooking(page: Page) {
  await page.goto('/professors');
  await page.getByPlaceholder(/search/i).fill(users.professor.name);
  await page.getByRole('button', { name: 'Request Meeting', exact: true }).click();
  await expect(page.getByRole('heading', { name: `Schedule with ${users.professor.name}` })).toBeVisible();
}
