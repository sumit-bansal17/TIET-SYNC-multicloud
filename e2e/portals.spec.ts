import { expect } from '@playwright/test';
import { login, openFacultyBooking, test } from './fixtures.js';

test('E2E-06 Admin adds and removes a professor and the student directory reflects both changes', async ({ page }) => {
  await login(page, 'admin');
  await page.goto('/admin/professors');
  await page.getByRole('button', { name: 'Add Professor' }).click();
  await page.getByPlaceholder(/Full Name/).fill('Taylor Testing');
  await page.getByPlaceholder('Email', { exact: true }).fill('taylor@thapar.edu');
  await page.getByPlaceholder(/Teacher Code/).fill('TCH-TEST');
  await page.getByPlaceholder(/Office Location/).fill('C-314');
  await page.getByRole('button', { name: 'Save Professor' }).click();
  await expect(page.getByRole('row', { name: /Taylor Testing/ })).toBeVisible();

  await login(page, 'student');
  await page.goto('/professors');
  await expect(page.getByRole('heading', { name: 'Taylor Testing' })).toBeVisible();

  await login(page, 'admin');
  await page.goto('/admin/professors');
  page.on('dialog', (dialog) => dialog.accept());
  await page.getByRole('row', { name: /Taylor Testing/ }).getByRole('button', { name: 'Remove' }).click();
  await expect(page.getByRole('row', { name: /Taylor Testing/ })).toHaveCount(0);

  await login(page, 'student');
  await page.goto('/professors');
  await expect(page.getByRole('heading', { name: 'Ada Faculty' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Taylor Testing' })).toHaveCount(0);
});

test('E2E-07 Student imports a timetable and the conflicting slot is disabled', async ({ page }) => {
  await login(page, 'student');
  await page.goto('/workspace');
  await page.getByRole('button', { name: /Import official timetable/ }).click();
  await page.locator('textarea').fill('Monday,0,Imported Algorithms,A101,Ada Faculty');
  await page.getByRole('button', { name: /Parse & Import/ }).click();
  await expect(page.getByText('Imported Algorithms', { exact: true })).toBeVisible();
  await openFacultyBooking(page);
  await expect(page.getByRole('option', { name: '8:00-8:50' })).toBeDisabled();
  await expect(page.getByText(/Schedule Conflict Detected/)).toBeVisible();
  await page.getByTestId('booking-slot').selectOption('8:50-9:40');
  await expect(page.getByRole('button', { name: 'Submit Meeting Request' })).toBeEnabled();
});

test('E2E-08 Direct URLs redirect to the authorized role dashboard', async ({ page }) => {
  await page.goto('/admin/dashboard');
  await expect(page).toHaveURL(/\/auth$/);
  await login(page, 'student');
  await page.goto('/admin/professors');
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto('/faculty/dashboard');
  await expect(page).toHaveURL(/\/dashboard$/);
  await login(page, 'professor');
  await page.goto('/admin/students');
  await expect(page).toHaveURL(/\/faculty\/dashboard$/);
  await login(page, 'admin');
  await page.goto('/faculty/dashboard');
  await expect(page).toHaveURL(/\/admin\/dashboard$/);
});

test('E2E-09 Login and student dashboard fit a 375px mobile viewport', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/auth/student-login');
  await expect(page.getByRole('button', { name: 'Sign In as Student' })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await login(page, 'student');
  await expect(page.getByRole('heading', { name: /Good afternoon, Sam/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
