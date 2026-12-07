// Duplicate-order warning. A purchase order in the same company within the last 30 days with
// the same SKUs, the same quantities and the same delivery location counts as a duplicate.
import { business } from '../../config/business.js';
import { addDays } from '../../utils/dates.js';

/** Case and spacing do not matter when comparing delivery locations. */
export const normalizeLocation = (text) =>
  String(text ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** "VL-14:20|CV-24:20" style key; order of lines does not matter (pure). */
export function linesKey(lines) {
  const totals = new Map();
  for (const l of lines) totals.set(l.sku, (totals.get(l.sku) ?? 0) + l.quantity);
  return [...totals.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([sku, qty]) => `${sku}:${qty}`)
    .join('|');
}

/** True when an existing order has the same lines and location (pure). */
export function isSameOrder(a, b) {
  return (
    normalizeLocation(a.deliveryLocation) === normalizeLocation(b.deliveryLocation) &&
    linesKey(a.lines) === linesKey(b.lines)
  );
}

/**
 * Purchase orders that look like the given order. Runs inside withOrg (tx), so only the
 * caller's company is searched.
 * @returns [{ poNo, issuedAt }]
 */
export async function findDuplicateOrders(tx, { organizationId, deliveryLocation, lines, today }) {
  const since = addDays(today, -business.duplicateWindowDays);
  const skus = [...new Set(lines.map((l) => l.sku))];
  const candidates = await tx.purchaseOrder.findMany({
    where: {
      organizationId,
      issuedAt: { gte: since },
      status: { not: 'CANCELED' },
      lines: { some: { sku: { in: skus } } },
    },
    select: {
      poNo: true,
      issuedAt: true,
      deliveryLocation: true,
      lines: { select: { sku: true, qtyOrdered: true } },
    },
    orderBy: { issuedAt: 'desc' },
  });
  return candidates
    .filter((po) =>
      isSameOrder(
        {
          deliveryLocation: po.deliveryLocation,
          lines: po.lines.map((l) => ({ sku: l.sku, quantity: l.qtyOrdered })),
        },
        { deliveryLocation, lines },
      ),
    )
    .map((po) => ({ poNo: po.poNo, issuedAt: po.issuedAt }));
}
