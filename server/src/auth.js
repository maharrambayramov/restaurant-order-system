import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { HttpError } from './errors.js';

export function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64);
  return `${salt.toString('hex')}:${hash.toString('hex')}`;
}

export function verifyPassword(password, stored) {
  const [saltHex, hashHex] = stored.split(':');
  const expected = Buffer.from(hashHex, 'hex');
  const actual = scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length);
  return timingSafeEqual(expected, actual);
}

export function signToken(user, secret) {
  return jwt.sign({ sub: user.id, username: user.username, role: user.role }, secret, {
    expiresIn: '12h',
  });
}

export function verifyToken(token, secret) {
  try {
    return jwt.verify(token, secret);
  } catch {
    return null;
  }
}

/** Express middleware: allows the request only for the given roles. */
export function requireRole(secret, ...roles) {
  return (req, _res, next) => {
    const header = req.get('authorization') || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    const user = token && verifyToken(token, secret);
    if (!user) return next(new HttpError(401, 'Please log in'));
    if (!roles.includes(user.role)) return next(new HttpError(403, 'Not allowed'));
    req.user = user;
    next();
  };
}
