import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import { AppError, ErrorCode } from '../utils/errors.js';

const tooMany = (_req, _res, next) =>
  next(
    new AppError(
      ErrorCode.RATE_LIMITED,
      'Too many requests. Please wait a minute and try again.',
      429,
    ),
  );

/** Sign-in and registration: 30 requests per IP per 15 minutes (on top of the account lockout). */
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => env.NODE_ENV === 'test',
  handler: tooMany,
});

// The per-user AI limiter (20 per minute) is added in Phase 7.
