import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { config } from '../config/index.js';
import { UserTokenPayload } from '../types/index.js';

export function generateToken(payload: UserTokenPayload, expiresIn?: string): string {
  // @ts-expect-error jsonwebtoken types mismatch for expiresIn string
  return jwt.sign(payload, config.jwtSecret, {
    expiresIn: expiresIn || config.jwtExpiresIn,
  });
}

export function verifyToken(token: string): UserTokenPayload & { exp?: number } {
  return jwt.verify(token, config.jwtSecret) as UserTokenPayload & { exp?: number };
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function getTokenExpiry(token: string): Date {
  const decoded = jwt.decode(token) as { exp?: number } | null;
  if (decoded?.exp) {
    return new Date(decoded.exp * 1000);
  }
  return new Date(Date.now() + 24 * 60 * 60 * 1000);
}
