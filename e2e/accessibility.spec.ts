import { AxeBuilder } from '@axe-core/playwright';
import { expect } from '@playwright/test';
import { login, test } from './fixtures.js';

for (const [index, role] of (['login', 'student', 'professor', 'admin'] as const).entries()) {
  test(`TC-A11Y-00${index + 1} reports WCAG A/AA findings for ${role}`, async ({ page }, info) => {
    if (role === 'login') await page.goto('/auth/student-login');
    else await login(page, role);
    await expect(page.getByRole('heading', { level: role === 'login' ? 2 : 1 }).first()).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(results.passes.length).toBeGreaterThan(0);
    await info.attach('axe-violations', {
      body: JSON.stringify(results.violations.map(({ id, impact, description, nodes }) => ({
        id, impact, description, targets: nodes.map(({ target }) => target),
      })), null, 2),
      contentType: 'application/json',
    });
  });
}
