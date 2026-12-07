import { AppError, ErrorCode } from '../utils/errors.js';

/** Allows the request when the signed-in user has at least one of the given roles. */
export function requireRole(...roles) {
  return (req, _res, next) => {
    const userRoles = req.user?.roles ?? [];
    if (roles.some((role) => userRoles.includes(role))) return next();
    return next(new AppError(ErrorCode.FORBIDDEN, 'You do not have access to this page.', 403));
  };
}
