import { withOrg } from '../db/withOrg.js';
import { AppError, ErrorCode } from '../utils/errors.js';

/**
 * Blocks companies that are not ACTIVE yet (e.g. PENDING_VERIFICATION).
 * Status is read fresh, because verification can finish after the user signed in.
 */
export async function requireActiveOrg(req, _res, next) {
  const org = await withOrg(req.user.organizationId, (tx) =>
    tx.organization.findUnique({
      where: { id: req.user.organizationId },
      select: { status: true },
    }),
  );
  if (org?.status === 'ACTIVE') return next();
  throw new AppError(
    ErrorCode.ORG_PENDING_VERIFICATION,
    'Your company is still being verified. You can browse list prices, but this action needs a verified company.',
    403,
  );
}
