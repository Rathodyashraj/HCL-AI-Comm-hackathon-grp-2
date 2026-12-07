import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import { business } from '../config/business.js';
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

/**
 * AI routes: 20 requests per signed-in user per minute (in memory). Use after authenticate.
 * Tests create their own small limiter with skipInTest: false.
 */
export function createAiLimiter({
  limit = business.ai.requestsPerMinute,
  windowMs = 60 * 1000,
  skipInTest = true,
} = {}) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (req) => `user:${req.user.id}`,
    skip: () => skipInTest && env.NODE_ENV === 'test',
    handler: (_req, _res, next) =>
      next(
        new AppError(
          ErrorCode.RATE_LIMITED,
          `You can ask the AI assistants ${limit} questions a minute. Please wait a moment and try again.`,
          429,
        ),
      ),
  });
}

export const aiLimiter = createAiLimiter();
