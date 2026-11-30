import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mock } from 'node:test';
import { configureTestEnvironment, NOW, TEST_API_PORT } from './environment.js';
import { clearDatabase, initializeDatabase } from './database.js';
import { booking, meeting, seed, timetable, users } from './fixtures.js';

export async function startTestServer({ port = 0, browserControl = false } = {}) {
  const uploads = await mkdtemp(join(tmpdir(), 'tiet-sync-server-'));
  configureTestEnvironment(uploads);
  mock.timers.enable({ apis: ['Date'], now: new Date(NOW) });
  const { default: app } = await import('../../../server/src/index.js');
  const { prisma } = await import('../../../server/src/prisma.js');

  async function reset(scenario = 'empty') {
    await clearDatabase(prisma);
    for (const name of await readdir(uploads)) await rm(join(uploads, name), { force: true, recursive: true });
    await seed(prisma);
    await timetable(prisma);
    if (['pending', 'double'].includes(scenario)) await meeting(prisma);
    if (scenario === 'double') {
      await meeting(prisma, { studentId: users.other.id, reason: 'Competing request for same period' });
    }
    if (scenario === 'notification') {
      await prisma.notification.create({ data: { userId: users.student.id, title: 'Fixture notice', message: 'One unread notification' } });
    }
  }

  const server = createServer(async (req, res) => {
    if (browserControl && req.method === 'POST' && req.url?.startsWith('/__test/reset/')) {
      const scenario = req.url.split('/').at(-1);
      if (req.headers['x-test-control'] !== 'tiet-sync-playwright' || !scenario || !['empty', 'pending', 'double', 'notification'].includes(scenario)) {
        res.writeHead(404).end();
        return;
      }
      try {
        await reset(scenario);
        res.writeHead(204).end();
      } catch (error) {
        console.error(error);
        res.writeHead(500).end();
      }
      return;
    }
    app(req, res);
  });

  async function close() {
    if (server.listening) await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await prisma.$disconnect();
    mock.timers.reset();
    await rm(uploads, { recursive: true, force: true });
  }

  try {
    await initializeDatabase(prisma);
    await reset();
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, '127.0.0.1', () => {
        server.off('error', reject);
        resolve();
      });
    });
  } catch (error) {
    await close();
    throw error;
  }
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Test listener did not bind a TCP port');
  return { url: `http://127.0.0.1:${address.port}`, close, booking };
}

if (process.argv.includes('--browser')) {
  const running = await startTestServer({ port: TEST_API_PORT, browserControl: true });
  console.log(`TIET-Sync browser test server at ${running.url}`);
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => void running.close());
  }
}
