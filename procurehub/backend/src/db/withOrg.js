import { prisma } from './prisma.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Runs fn(tx) in one transaction scoped to a company.
 * It first sets app.org_id (transaction-local), which the RLS policies compare
 * against organization_id, so every query in fn only sees and writes that company's rows.
 *
 * orgId must come from the signed-in user's JWT, never from the request body.
 *
 *   const items = await withOrg(req.user.organizationId, (tx) => tx.contractPrice.findMany());
 */
export async function withOrg(orgId, fn, options = {}) {
  if (typeof orgId !== 'string' || !UUID.test(orgId)) {
    throw new Error('withOrg needs a valid organization id.');
  }
  return prisma.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT set_config('app.org_id', ${orgId}, true)`;
      return fn(tx);
    },
    { maxWait: 5000, timeout: 15000, ...options },
  );
}
