import jwt from 'jsonwebtoken';
import { config } from '../config.js';

export function signSession(user: { id: string; role: string }) {
  return jwt.sign({ id: user.id, role: user.role }, config.jwtSecret, {
    expiresIn: '7d',
    issuer: config.jwtIssuer,
    audience: config.jwtAudience,
  });
}

export function verifySession(token: string): { id: string; role: string } {
  return jwt.verify(token, config.jwtSecret, {
    issuer: config.jwtIssuer,
    audience: config.jwtAudience,
  }) as { id: string; role: string };
}
