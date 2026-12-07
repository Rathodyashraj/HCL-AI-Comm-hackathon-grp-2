// Runs the three-way match for an invoice against the database and saves the result.
// Called by the seed, after every goods receipt (receipts can clear a hold or a backorder)
// and when a hold is resolved. `db` is a transaction client (withOrg tx, or the admin
// client in the seed).
import { business } from '../../config/business.js';
import { addDays } from '../../utils/dates.js';
import { audit } from '../../utils/audit.js';
import { matchInvoice } from './threeWayMatch.js';

/** True once the Finance controller has accepted this invoice's price variance. */
export const varianceAccepted = (invoice) =>
  Array.isArray(invoice.resolution) &&
  invoice.resolution.some((r) => r.action === 'ACCEPT_VARIANCE');

/** Loads everything the match needs and runs it (no writes). */
export async function computeMatch(db, invoiceId) {
  const invoice = await db.invoice.findUniqueOrThrow({
    where: { id: invoiceId },
    include: {
      lines: { include: { purchaseOrderLine: true } },
      purchaseOrder: { select: { paymentTermsDays: true } },
    },
  });
  const poLineIds = invoice.lines.map((l) => l.purchaseOrderLineId);

  const damaged = await db.goodsReceiptLine.groupBy({
    by: ['purchaseOrderLineId'],
    where: { purchaseOrderLineId: { in: poLineIds } },
    _sum: { qtyDamaged: true },
  });
  const damagedBy = new Map(damaged.map((d) => [d.purchaseOrderLineId, d._sum.qtyDamaged ?? 0]));

  // Units already billed on invoices issued before this one (earlier date, or same date and
  // a lower invoice number), so two invoices cannot both bill the same received units.
  const earlier = await db.invoiceLine.findMany({
    where: {
      purchaseOrderLineId: { in: poLineIds },
      invoiceId: { not: invoice.id },
      invoice: {
        OR: [
          { issueDate: { lt: invoice.issueDate } },
          { issueDate: invoice.issueDate, invoiceNo: { lt: invoice.invoiceNo } },
        ],
      },
    },
    select: { purchaseOrderLineId: true, quantity: true },
  });
  const billedBefore = new Map();
  for (const e of earlier) {
    billedBefore.set(
      e.purchaseOrderLineId,
      (billedBefore.get(e.purchaseOrderLineId) ?? 0) + e.quantity,
    );
  }

  const result = matchInvoice({
    toleranceBp: business.priceToleranceBp,
    varianceAccepted: varianceAccepted(invoice),
    lines: invoice.lines.map((l) => ({
      sku: l.sku,
      productName: l.purchaseOrderLine.productName,
      quantity: l.quantity,
      unitPrice: l.unitPrice,
      poUnitPrice: l.purchaseOrderLine.unitPrice,
      qtyOrdered: l.purchaseOrderLine.qtyOrdered,
      qtyReceived: l.purchaseOrderLine.qtyReceived,
      qtyDamaged: damagedBy.get(l.purchaseOrderLineId) ?? 0,
      invoicedBefore: billedBefore.get(l.purchaseOrderLineId) ?? 0,
    })),
  });
  return {
    invoice,
    result,
    dueDate: addDays(invoice.issueDate, invoice.purchaseOrder.paymentTermsDays),
    productNames: new Map(invoice.lines.map((l) => [l.sku, l.purchaseOrderLine.productName])),
  };
}

/**
 * Matches the invoice again and saves status, variance, hold reason and due date.
 * Released invoices are never changed. A status change is written to the audit log.
 */
export async function rematchInvoice(db, invoiceId, { actorId = null } = {}) {
  const { invoice, result, dueDate } = await computeMatch(db, invoiceId);
  if (invoice.status === 'RELEASED') return invoice;

  const updated = await db.invoice.update({
    where: { id: invoice.id },
    data: {
      status: result.status,
      varianceBp: result.varianceBp,
      holdReason: result.holdReason,
      dueDate,
    },
  });
  if (invoice.status !== result.status) {
    await audit(db, {
      organizationId: invoice.organizationId,
      actorId,
      action: result.status === 'ON_HOLD' ? 'INVOICE_ON_HOLD' : `INVOICE_${result.status}`,
      entity: 'Invoice',
      entityId: invoice.id,
      details: {
        invoiceNo: invoice.invoiceNo,
        from: invoice.status,
        to: result.status,
        ...(result.holdReason && { reason: result.holdReason }),
      },
    });
  }
  return updated;
}

/** Matches every open invoice of a purchase order again (after a goods receipt). */
export async function rematchPurchaseOrderInvoices(db, purchaseOrderId, options) {
  const invoices = await db.invoice.findMany({
    where: { purchaseOrderId, status: { not: 'RELEASED' } },
    select: { id: true },
    orderBy: [{ issueDate: 'asc' }, { invoiceNo: 'asc' }],
  });
  for (const inv of invoices) await rematchInvoice(db, inv.id, options);
}
