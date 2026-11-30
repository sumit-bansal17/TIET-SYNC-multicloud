import { mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { afterAll, beforeAll, beforeEach, vi } from 'vitest';
import { configureTestEnvironment, NOW } from './environment.js';
import { clearDatabase, initializeDatabase } from './database.js';
import { PASSWORD, seed, users, type Account } from './fixtures.js';

const realNodeEnv = process.env.NODE_ENV;
const uploads = mkdtempSync(join(tmpdir(), 'tiet-sync-api-'));
configureTestEnvironment(uploads);
const { default: app } = await import('../../../server/src/index.js');
export const { prisma } = await import('../../../server/src/prisma.js');
const { config } = await import('../../../server/src/config.js');
export const api = request(app);

beforeAll(() => initializeDatabase(prisma));
beforeEach(async () => {
  vi.setSystemTime(new Date(NOW));
  await clearDatabase(prisma);
  for (const name of readdirSync(uploads)) rmSync(join(uploads, name), { recursive: true, force: true });
  await seed(prisma);
});
afterAll(async () => {
  vi.useRealTimers();
  if (realNodeEnv) process.env.NODE_ENV = realNodeEnv;
  await prisma.$disconnect();
  rmSync(uploads, { recursive: true, force: true });
});

export function token(account: Account, expiresIn = 3600) {
  return jwt.sign({ id: users[account].id, role: users[account].role }, config.jwtSecret, {
    issuer: config.jwtIssuer, audience: config.jwtAudience, expiresIn,
  });
}

export async function loginAs(account: Account) {
  return api.post('/api/auth/login').send({ email: users[account].email, password: PASSWORD });
}
