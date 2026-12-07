import jwt from 'jsonwebtoken';
import { env } from '../../config/env.js';
import { business } from '../../config/business.js';

export const SESSION_COOKIE = 'ph_session';

const sessionMs = business.auth.sessionHours * 60 * 60 * 1000;

/** JWT with the user id (sub), company, roles and approver title. */
export function signSession(user) {
  return jwt.sign(
    { organizationId: user.organizationId, roles: user.roles, title: user.title ?? null },
    env.JWT_SECRET,
    { subject: user.id, expiresIn: `${business.auth.sessionHours}h`, algorithm: 'HS256' },
  );
}

/** Returns { id, organizationId, roles, title } or throws if the token is invalid or expired. */
export function verifySession(token) {
  const payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
  return {
    id: payload.sub,
    organizationId: payload.organizationId,
    roles: payload.roles ?? [],
    title: payload.title ?? null,
  };
}

export const sessionCookieOptions = Object.freeze({
  httpOnly: true,
  sameSite: 'lax',
  secure: env.NODE_ENV === 'production',
  path: '/',
  maxAge: sessionMs,
});

export const clearCookieOptions = Object.freeze({
  httpOnly: true,
  sameSite: 'lax',
  secure: env.NODE_ENV === 'production',
  path: '/',
});
