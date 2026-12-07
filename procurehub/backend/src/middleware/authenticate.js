import { AppError, ErrorCode } from '../utils/errors.js';
import { SESSION_COOKIE, verifySession } from '../modules/auth/token.js';

/** Reads the JWT cookie and sets req.user = { id, organizationId, roles, title }. */
export function authenticate(req, _res, next) {
  const token = req.cookies?.[SESSION_COOKIE];
  if (!token) {
    return next(new AppError(ErrorCode.UNAUTHENTICATED, 'Please sign in.', 401));
  }
  try {
    req.user = verifySession(token);
    return next();
  } catch {
    return next(
      new AppError(
        ErrorCode.UNAUTHENTICATED,
        'Your session has expired. Please sign in again.',
        401,
      ),
    );
  }
}
