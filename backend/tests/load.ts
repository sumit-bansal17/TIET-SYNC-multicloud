import { mkdir, writeFile } from 'node:fs/promises';
import autocannon from 'autocannon';
import { startTestServer } from './helpers/test-server.js';
import { PASSWORD, users } from './helpers/fixtures.js';

const running = await startTestServer();
try {
  const loginBody = JSON.stringify({ email: users.student.email, password: PASSWORD });
  const loginHeaders = { 'content-type': 'application/json' };
  const session = await fetch(running.url + '/api/auth/login', { method: 'POST', headers: loginHeaders, body: loginBody });
  if (!session.ok) throw new Error(`Fixture login failed with HTTP ${session.status}`);
  const { token } = await session.json();

  // Keep the aggregate under the deployed API's global request cap for this run.
  const workloads = [
    { name: 'Professor directory', path: '/api/professors', method: 'GET', connections: 17, rate: 9 },
    { name: 'Student login', path: '/api/auth/login', method: 'POST', connections: 16, rate: 7, headers: loginHeaders, body: loginBody },
    { name: 'Professor availability', path: `/api/professors/professor/availability?date=${running.booking.date}`,
      method: 'GET', connections: 17, rate: 9, headers: { authorization: `Bearer ${token}` } },
  ];

  async function benchmark(workload: typeof workloads[number]) {
    const started = performance.now();
    const latencies: number[] = [];
    const instance = autocannon({
      url: running.url, duration: 30, connections: workload.connections, overallRate: workload.rate,
      requests: [{ path: workload.path, method: workload.method, headers: workload.headers, body: workload.body }],
    });
    instance.on('response', (_client: object, _status: number, _bytes: number, latency: number) => latencies.push(latency));
    const result = await new Promise<any>((resolve, reject) => {
      instance.once('done', resolve);
      instance.once('error', reject);
    });
    latencies.sort((a, b) => a - b);
    const attempts = latencies.length + result.errors;
    if (!attempts) throw new Error(`No requests measured for ${workload.name}`);
    return {
      name: workload.name, path: workload.path, method: workload.method,
      durationSeconds: +((performance.now() - started) / 1000).toFixed(2), connections: workload.connections, rateLimit: workload.rate,
      responses: latencies.length, connectionErrors: result.errors, non2xx: result.non2xx, attempts,
      averageMs: latencies.length ? +(latencies.reduce((sum, latency) => sum + latency, 0) / latencies.length).toFixed(2) : null,
      p95Ms: latencies.length ? +latencies[Math.ceil(latencies.length * 0.95) - 1].toFixed(2) : null,
      errorPercent: +((result.errors + result.non2xx) / attempts * 100).toFixed(2),
    };
  }

  const results = await Promise.all(workloads.map(benchmark));
  await mkdir('test-results', { recursive: true });
  await writeFile('test-results/load.json', JSON.stringify(results, null, 2) + '\n');
  console.table(results.map(({ name, attempts, averageMs, p95Ms, errorPercent }) => ({ name, attempts, averageMs, p95Ms, errorPercent })));
  if (results.some((result) => result.errorPercent > 0)) process.exitCode = 1;
} finally {
  await running.close();
}
