import { readFileSync } from 'node:fs';
import { parse } from 'dotenv';

export const NOW = '2026-11-15T12:00:00Z';
export const MONDAY = '2026-11-16';
export const TEST_API_PORT = 15050;
export const TEST_WEB_PORT = 13000;
const testEnv = parse(readFileSync(new URL('../../../.env.test', import.meta.url)));

export function configureTestEnvironment(uploads: string) {
  Object.assign(process.env, testEnv, {
    TZ: 'UTC',
    PORT: String(TEST_API_PORT),
    CLIENT_URL: `http://127.0.0.1:${TEST_WEB_PORT}`,
    TEST_UPLOADS_DIR: uploads,
  });
}
