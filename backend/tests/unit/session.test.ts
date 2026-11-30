import jwt from 'jsonwebtoken';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { signSession, verifySession } from '../../../server/src/utils/session.js';
import { NOW } from '../helpers/environment.js';

vi.mock('../../../server/src/config.js', () => ({
  config: { jwtSecret: 'unit-test-key-not-for-servers', jwtIssuer: 'test-issuer', jwtAudience: 'test-audience' },
}));

const claims = { id: 'fixture-student', role: 'STUDENT' };
beforeEach(() => vi.setSystemTime(new Date(NOW)));
afterEach(() => vi.useRealTimers());

test('TC-UTIL-004 signs a session with identity, issuer, audience and seven-day expiry', () => {
  const decoded = verifySession(signSession(claims));
  expect(decoded).toMatchObject({
    ...claims, iss: 'test-issuer', aud: 'test-audience', exp: Math.floor(Date.parse(NOW) / 1000) + 7 * 24 * 3600,
  });
});

test('TC-UTIL-005 expires sessions at the exact JWT time boundary', () => {
  const session = signSession(claims);
  const expiry = Date.parse(NOW) + 7 * 24 * 3600 * 1000;
  vi.setSystemTime(new Date(expiry - 1000));
  expect(verifySession(session)).toMatchObject(claims);
  vi.setSystemTime(new Date(expiry));
  expect(() => verifySession(session)).toThrow(jwt.TokenExpiredError);
});

test('TC-UTIL-006 rejects a damaged signature', () => {
  const [header, payload] = signSession(claims).split('.');
  expect(() => verifySession(`${header}.${payload}.invalidsignature`)).toThrow(/invalid signature/i);
});
