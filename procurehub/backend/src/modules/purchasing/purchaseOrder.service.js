// Purchase order creation: runs inside the approving transaction (tx), so the PO, the budget
// commit, the requisition status and the audit rows are saved together or not at all.
// Used on the last approval and on auto-approval.
import { audit } from '../../utils/audit.js';
import { addDays, today } from '../../utils/dates.js';
import { AppError, ErrorCode } from '../../utils/errors.js';
import { formatINR, sumPaise, withGst } from '../../utils/money.js';
import { nextDocumentNumber } from '../../utils/numbering.js';
import { budgetExceededMessage, checkBudget } from '../requisitions/budget.js';
import { notifyUsers } from '../notifications/notify.js';

/** Groups requisition lines by supplier, keeping line order (pure). */
export function groupBySupplier(lines, supplierOf) {
  const groups = new Map();
  for (const line of lines) {
    const supplierId = supplierOf(line.sku);
    if (!groups.has(supplierId)) groups.set(supplierId, []);
    groups.get(supplierId).push(line);
  }
  return groups;
}

/**
 * Issues the purchase order(s) for an APPROVED requisition: one PO per supplier.
 * Commits the budget (spent += subtotal), re-checking it first, and moves the
 * requisition to ORDERED. Throws BUDGET_EXCEEDED (422) if the budget no longer covers it.
 * @returns created purchase orders [{ id, poNo, supplierId, total }]
 */
export async function createFromRequisition(tx, requisition, { actorId = null } = {}) {
  const r = await tx.requisition.findUniqueOrThrow({
    where: { id: requisition.id },
    include: { lines: { orderBy: { lineNo: 'asc' } }, costCenter: true },
  });
  if (r.status !== 'APPROVED') {
    throw new Error(`Cannot issue a PO for a ${r.status} requisition.`);
  }
  const org = await tx.organization.findUniqueOrThrow({
    where: { id: r.organizationId },
    select: { orgCode: true, paymentTermsDays: true },
  });

  // Commit the budget. The conditional update makes the check and the commit one step,
  // so two approvals at the same moment cannot both spend the last of a budget.
  const cc = r.costCenter;
  const budget = checkBudget({
    annualBudget: cc.annualBudget,
    spent: cc.spent,
    amount: r.subtotal,
  });
  const committed = budget.withinBudget
    ? await tx.costCenter.updateMany({
        where: { id: cc.id, spent: { lte: cc.annualBudget - r.subtotal } },
        data: { spent: { increment: r.subtotal } },
      })
    : { count: 0 };
  if (committed.count !== 1) {
    const fresh = await tx.costCenter.findUniqueOrThrow({ where: { id: cc.id } });
    throw new AppError(
      ErrorCode.BUDGET_EXCEEDED,
      `${budgetExceededMessage({
        amount: r.subtotal,
        remaining: fresh.annualBudget - fresh.spent,
        costCenterCode: cc.code,
      })} Reject it or send it back.`,
      422,
    );
  }

  const items = await tx.catalogItem.findMany({
    where: { sku: { in: r.lines.map((l) => l.sku) } },
    select: { sku: true, supplierId: true, leadTimeDays: true },
  });
  const itemBySku = new Map(items.map((i) => [i.sku, i]));
  const day = today();
  const issuedAt = new Date();

  const created = [];
  for (const [supplierId, lines] of groupBySupplier(
    r.lines,
    (sku) => itemBySku.get(sku).supplierId,
  )) {
    const poNo = await nextDocumentNumber(tx, {
      organizationId: r.organizationId,
      orgCode: org.orgCode,
      key: 'PO',
      year: day.getUTCFullYear(),
    });
    const totals = withGst(sumPaise(lines.map((l) => l.lineTotal)));
    const po = await tx.purchaseOrder.create({
      data: {
        organizationId: r.organizationId,
        poNo,
        requisitionId: r.id,
        supplierId,
        costCenterId: r.costCenterId,
        deliveryLocation: r.deliveryLocation,
        status: 'ISSUED',
        issuedAt,
        paymentTermsDays: org.paymentTermsDays,
        subtotal: totals.subtotal,
        gst: totals.gst,
        total: totals.total,
        lines: {
          create: lines.map((l, i) => ({
            organizationId: r.organizationId,
            lineNo: i + 1,
            sku: l.sku,
            productName: l.productName,
            qtyOrdered: l.quantity,
            unitPrice: l.unitPrice,
            lineTotal: l.lineTotal,
            promisedDate: addDays(day, itemBySku.get(l.sku).leadTimeDays),
          })),
        },
      },
    });
    await audit(tx, {
      organizationId: r.organizationId,
      actorId,
      action: 'PO_ISSUED',
      entity: 'PurchaseOrder',
      entityId: po.id,
      details: {
        poNo,
        reqNo: r.reqNo,
        requisitionId: r.id,
        total: totals.total,
        lines: lines.length,
      },
    });
    created.push({ id: po.id, poNo, supplierId, total: totals.total });
  }

  await tx.requisition.update({ where: { id: r.id }, data: { status: 'ORDERED' } });
  await audit(tx, {
    organizationId: r.organizationId,
    actorId,
    action: 'BUDGET_COMMITTED',
    entity: 'Requisition',
    entityId: r.id,
    details: { costCenter: cc.code, amount: r.subtotal, remainingAfter: budget.after },
  });
  await notifyUsers(tx, {
    organizationId: r.organizationId,
    userIds: [r.requesterId],
    type: 'PO_ISSUED',
    message: `${r.reqNo} is approved. ${created.map((p) => p.poNo).join(', ')} issued (${formatINR(r.total)} incl. GST).`,
    link: `/orders/${created[0].id}`,
  });
  return created;
}
