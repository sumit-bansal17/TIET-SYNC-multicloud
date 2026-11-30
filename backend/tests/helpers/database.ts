import { execFileSync } from 'node:child_process';
import type { PrismaClient } from '@prisma/client';

export async function initializeDatabase(prisma: PrismaClient) {
  if (process.env.NODE_ENV !== 'test' || process.env.DATABASE_URL !== 'file::memory:?cache=shared') {
    throw new Error('Test bootstrap requires the isolated in-memory SQLite datasource');
  }
  const databases = await prisma.$queryRawUnsafe<Array<{ name: string; file: string }>>('PRAGMA database_list');
  if (databases.find((database) => database.name === 'main')?.file !== '') {
    throw new Error('Refusing to seed a file-backed database');
  }
  await prisma.$executeRawUnsafe('PRAGMA foreign_keys = ON');
  const sql = execFileSync(process.execPath, [
    'node_modules/prisma/build/index.js', 'migrate', 'diff', '--from-empty',
    '--to-schema-datamodel', 'prisma/schema.prisma', '--script',
  ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  for (const statement of sql.replace(/^--.*$/gm, '').split(';').map((part) => part.trim()).filter(Boolean)) {
    await prisma.$executeRawUnsafe(statement);
  }
}

export async function clearDatabase(prisma: PrismaClient) {
  await prisma.$transaction([
    prisma.auditLog.deleteMany(), prisma.meetingRequest.deleteMany(),
    prisma.user.deleteMany(), prisma.classroom.deleteMany(), prisma.department.deleteMany(),
  ]);
}
