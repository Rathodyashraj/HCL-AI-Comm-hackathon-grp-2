// Error codes used across the API. Add new codes here as modules need them.
export const ErrorCode = Object.freeze({
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  INVALID_JSON: 'INVALID_JSON',
  PAYLOAD_TOO_LARGE: 'PAYLOAD_TOO_LARGE',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  FORBIDDEN: 'FORBIDDEN',
  RATE_LIMITED: 'RATE_LIMITED',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  ACCOUNT_LOCKED: 'ACCOUNT_LOCKED',
  ORG_PENDING_VERIFICATION: 'ORG_PENDING_VERIFICATION',
  GSTIN_ALREADY_REGISTERED: 'GSTIN_ALREADY_REGISTERED',
  EMAIL_ALREADY_REGISTERED: 'EMAIL_ALREADY_REGISTERED',
  BUDGET_EXCEEDED: 'BUDGET_EXCEEDED',
  CART_EMPTY: 'CART_EMPTY',
  INVALID_STATE: 'INVALID_STATE',
  SELF_APPROVAL: 'SELF_APPROVAL',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
});

/**
 * An expected error with a safe message for the client.
 * Sent as { error: { code, message, details? } } with the given HTTP status.
 */
export class AppError extends Error {
  constructor(code, message, status = 400, details = undefined) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}
