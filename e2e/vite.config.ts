import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { TEST_API_PORT, TEST_WEB_PORT } from '../backend/tests/helpers/environment.js';

export default defineConfig({
  plugins: [react()],
  envDir: false,
  define: { 'import.meta.env.VITE_API_URL': JSON.stringify('/api') },
  build: { outDir: 'test-results/vite', emptyOutDir: true },
  preview: {
    host: '127.0.0.1',
    port: TEST_WEB_PORT,
    strictPort: true,
    proxy: { '/api': { target: `http://127.0.0.1:${TEST_API_PORT}`, changeOrigin: true } },
  },
});
