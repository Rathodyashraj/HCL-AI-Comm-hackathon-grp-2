import { maskDeep } from './mask.js';

/** Makes details JSON-safe for Prisma: BigInt -> string, Date -> ISO string. */
function toJsonSafe(value) {
  return JSON.parse(JSON.stringify(value, (_key, v) => (typeof v === 'bigint' ? v.toString() : v)));
}

/**
 * Writes one insert-only audit row. Pass the transaction client (tx) so the audit row
 * commits or rolls back with the change it describes. Personal identifiers in details are masked.
 *
 *   await audit(tx, { organizationId, actorId, action: 'REQUISITION_SUBMITTED',
 *                     entity: 'Requisition', entityId: req.id, details: { reqNo } });
 */
export function audit(db, { organizationId, actorId = null, action, entity, entityId, details }) {
  return db.auditLog.create({
    data: {
      organizationId,
      actorId,
      action,
      entity,
      entityId: String(entityId),
      details: details === undefined ? undefined : maskDeep(toJsonSafe(details)),
    },
  });
}
