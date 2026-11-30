import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { PrismaClient, type Prisma } from '@prisma/client';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
if (process.env.NODE_ENV !== 'test') dotenv.config({ path: path.join(rootDir, '.env') });

/**
 * Prisma CLI resolves SQLite paths relative to prisma/schema.prisma.
 * Prisma Client resolves them relative to process.cwd().
 * Always pin the dev file to <repo>/prisma/dev.db so migrate/seed/server agree.
 */
export function resolveDatabaseUrl() {
  const raw = process.env.DATABASE_URL || 'file:./dev.db';
  if (!raw.startsWith('file:')) return raw;
  const filePath = raw.slice('file:'.length);
  if (path.isAbsolute(filePath)) return `file:${filePath}`;
  return `file:${path.join(rootDir, 'prisma', 'dev.db')}`;
}

const memoryAdapter = process.env.NODE_ENV === 'test' && process.env.DATABASE_URL === 'file::memory:?cache=shared'
  ? new (await import('@prisma/adapter-libsql')).PrismaLibSQL({ url: 'file::memory:?cache=shared' })
  : undefined;

const clientOptions: Prisma.PrismaClientOptions = memoryAdapter ? { adapter: memoryAdapter } : {
  datasources: { db: { url: resolveDatabaseUrl() } },
  log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
};

export const prisma = new PrismaClient(clientOptions);
