import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  envDir: false,
  define: { 'import.meta.env.VITE_API_URL': JSON.stringify('/api') },
  test: {
    include: ['frontend/tests/**/*.test.jsx'],
    environment: 'jsdom',
    environmentOptions: { jsdom: { url: 'http://localhost:3000' } },
    setupFiles: ['frontend/tests/setup.js'],
    reporters: ['default', 'json'],
    outputFile: { json: 'test-results/frontend-vitest.json' },
    coverage: {
      include: ['src/**/*.{js,jsx,ts}'],
      reportsDirectory: 'coverage/frontend',
      reporter: ['text', 'text-summary', 'html', 'lcov', 'json-summary'],
    },
  },
});
