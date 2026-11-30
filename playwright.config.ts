import { defineConfig, devices } from '@playwright/test';
import { TEST_API_PORT, TEST_WEB_PORT } from './backend/tests/helpers/environment.js';

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.ts',
  workers: 1,
  outputDir: 'test-results/playwright-artifacts',
  retries: 1,
  failOnFlakyTests: true,
  reporter: [['list'], ['html', { open: 'never' }], ['json', { outputFile: 'test-results/e2e.json' }]],
  use: {
    ...devices['Desktop Chrome'],
    baseURL: `http://127.0.0.1:${TEST_WEB_PORT}`,
    timezoneId: 'UTC',
    serviceWorkers: 'block',
    screenshot: 'only-on-failure',
    trace: 'on-first-retry',
    launchOptions: {
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
      args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', '--disable-quic'],
    },
  },
  webServer: [
    { command: 'tsx backend/tests/helpers/test-server.ts --browser', url: `http://127.0.0.1:${TEST_API_PORT}/api/ready`, reuseExistingServer: false },
    { command: 'vite build --config e2e/vite.config.ts && vite preview --config e2e/vite.config.ts', url: `http://127.0.0.1:${TEST_WEB_PORT}`, reuseExistingServer: false },
  ],
});
