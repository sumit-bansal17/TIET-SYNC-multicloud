import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['backend/tests/{unit,integration,api}/**/*.test.ts'],
    environment: 'node',
    pool: 'forks',
    maxWorkers: 2,
    reporters: ['default', 'json'],
    outputFile: { json: 'test-results/backend-vitest.json' },
    coverage: {
      include: ['server/src/**/*.ts'],
      reportsDirectory: 'coverage/backend',
      reporter: ['text', 'text-summary', 'html', 'lcov', 'json-summary'],
    },
  },
});
