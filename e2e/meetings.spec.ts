import { expect } from '@playwright/test';
import { login, openFacultyBooking, test } from './fixtures.js';
import { booking, PDF } from '../backend/tests/helpers/fixtures.js';

test('E2E-01 Student requests a meeting with a PDF and sees pending status', async ({ page }) => {
  await login(page, 'student');
  await openFacultyBooking(page);
  await page.getByTestId('booking-date').fill(booking.date);
  await page.getByTestId('booking-slot').selectOption(booking.timeSlot);
  await page.getByPlaceholder(/Detail the topics/).fill(booking.reason);
  await page.getByTestId('booking-attachment').setInputFiles({ name: 'outline.pdf', mimeType: 'application/pdf', buffer: PDF });
  await page.getByRole('button', { name: 'Submit Meeting Request' }).click();
  await page.getByRole('link', { name: 'My Requests' }).click();
  await expect(page.getByText(booking.reason)).toBeVisible();
  await expect(page.getByTestId('request-card').getByText('pending', { exact: true })).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: /outline\.pdf/ }).click();
  expect((await download).suggestedFilename()).toBe('outline.pdf');
});

test.describe('Existing pending request', () => {
  test.use({ scenario: 'pending' });

  test('E2E-02 Professor accepts and the student sees the notification and status', async ({ page }) => {
    await login(page, 'professor');
    await page.getByRole('link', { name: 'Meeting Requests' }).click();
    await page.getByRole('button', { name: 'Accept (Lock Slot)' }).click();
    await expect(page.getByTestId('request-card').getByText('accepted', { exact: true })).toBeVisible();
    await login(page, 'student');
    await page.getByRole('button', { name: 'Notifications' }).click();
    await expect(page.getByText('Meeting Accepted', { exact: true })).toBeVisible();
    await page.goto('/requests');
    await expect(page.getByTestId('request-card').getByText('accepted', { exact: true })).toBeVisible();
  });

  test('E2E-03 Professor rejects with a remark visible to the student', async ({ page }) => {
    await login(page, 'professor');
    await page.goto('/requests');
    await page.getByRole('button', { name: 'Reject with Remark' }).click();
    await page.getByPlaceholder(/Please join group/).fill('I am at a faculty seminar.');
    await page.getByRole('button', { name: 'Confirm Reject' }).click();
    await expect(page.getByTestId('request-card').getByText('rejected', { exact: true })).toBeVisible();
    await login(page, 'student');
    await page.goto('/requests');
    await expect(page.getByText('I am at a faculty seminar.', { exact: false })).toBeVisible();
  });

  test('E2E-04 Professor proposes another time and the student agrees', async ({ page }) => {
    await login(page, 'professor');
    await page.goto('/requests');
    await page.getByRole('button', { name: 'Suggest New Time' }).click();
    await page.locator('input[type=date]').fill(booking.date);
    await page.getByRole('combobox').selectOption('8:50-9:40');
    await page.getByRole('button', { name: 'Confirm Reschedule' }).click();
    await expect(page.getByText('reschedule_proposed', { exact: true })).toBeVisible();
    await login(page, 'student');
    await page.goto('/requests');
    await page.getByRole('button', { name: 'Agree to New Time' }).click();
    await expect(page.getByTestId('request-card').getByText('pending', { exact: true })).toBeVisible();
    await expect(page.getByText(/2026-11-16 \(8:50-9:40\)/)).toBeVisible();
  });
});

test.describe('Competing pending requests', () => {
  test.use({ scenario: 'double' });

  test('E2E-05 Professor cannot accept two requests for the same period', async ({ page }) => {
    await login(page, 'professor');
    await page.goto('/requests');
    const accept = page.getByRole('button', { name: 'Accept (Lock Slot)' });
    await expect(accept).toHaveCount(2);
    await accept.first().click();
    await expect(accept).toHaveCount(1);
    const message = new Promise<string>((resolve) => page.once('dialog', async (dialog) => {
      resolve(dialog.message());
      await dialog.accept();
    }));
    await accept.click();
    expect(await message).toMatch(/already been booked/);
    await expect(accept).toHaveCount(1);
  });
});
