import { ZodError } from 'zod';
import { AppError, ErrorCode } from '../utils/errors.js';
import { maskText } from '../utils/mask.js';

function send(res, status, code, message, details) {
  const error = { code, message };
  if (details !== undefined) error.details = details;
  res.status(status).json({ error });
}

/** Catch-all for routes that do not exist. */
export function notFound(req, _res, next) {
  next(new AppError(ErrorCode.NOT_FOUND, `No route for ${req.method} ${req.path}.`, 404));
}

/** Turns any thrown error into { error: { code, message } }. Never leaks stack traces. */
// Express recognises error handlers by their four arguments, so `_next` must stay.
export function errorHandler(err, _req, res, _next) {
  if (err instanceof AppError) {
    return send(res, err.status, err.code, err.message, err.details);
  }

  if (err instanceof ZodError) {
    const details = err.issues.map((issue) => ({
      field: issue.path.join('.') || '(request)',
      message: issue.message,
    }));
    // The first message is shown as-is; details lets forms put each message on its field.
    return send(res, 400, ErrorCode.VALIDATION_ERROR, details[0].message, details);
  }

  // Unique constraint hit by a race the service did not pre-check.
  if (err?.code === 'P2002') {
    return send(res, 409, ErrorCode.CONFLICT, 'This record already exists.');
  }

  // Errors raised by express.json()
  if (err?.type === 'entity.parse.failed') {
    return send(res, 400, ErrorCode.INVALID_JSON, 'The request body is not valid JSON.');
  }
  if (err?.type === 'entity.too.large') {
    return send(res, 413, ErrorCode.PAYLOAD_TOO_LARGE, 'The request body is too large.');
  }

  console.error('[error]', maskText(err?.stack ?? String(err)));
  return send(res, 500, ErrorCode.INTERNAL_ERROR, 'Something went wrong. Please try again.');
}
