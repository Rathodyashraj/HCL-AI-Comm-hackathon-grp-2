import { withOrg } from '../../db/withOrg.js';
import { AppError, ErrorCode } from '../../utils/errors.js';
import { paiseToNumber } from '../../utils/money.js';
import { business } from '../../config/business.js';
import { audit } from '../../utils/audit.js';
import { parseIsoDate, toIsoDate, today } from '../../utils/dates.js';
import { nextDocumentNumber } from '../../utils/numbering.js';
import { rematchPurchaseOrderInvoices } from '../invoices/invoiceMatch.js';
import { TITLE_LABELS } from '../requisitions/approvalRoute.js';

const n = paiseToNumber;

/** Damage must be reported within 48 hours of receipt. */
export const damageReportBy = (receivedAt) =>
  new Date(receivedAt.getTime() + business.damageReportHours * 60 * 60 * 1000);

/** Plain-language timeline label for an audit row (pure). */
export function timelineLabel(action, details = {}, actorName) {
  const who = actorName ?? 'System';
  const title = details?.title ? ` (${TITLE_LABELS[details.title] ?? details.title})` : '';
  switch (action) {
    case 'REQUISITION_CREATED':
      return `${who} created the requisition`;
    case 'REQUISITION_UPDATED':
      return `${who} edited the requisition`;
    case 'REQUISITION_SUBMITTED':
      return `${who} submitted ${details?.reqNo ?? 'the requisition'} for approval`;
    case 'REQUISITION_AUTO_APPROVED':
      return `${details?.reqNo ?? 'Requisition'} auto-approved (within the auto-approval limit)`;
    case 'APPROVAL_APPROVED':
      return `${who}${title} approved step ${details?.stepNo}`;
    case 'APPROVAL_REJECTED':
      return `${who}${title} rejected the requisition`;
    case 'APPROVAL_SENT_BACK':
      return `${who}${title} sent the requisition back for changes`;
    case 'APPROVAL_OVERDUE':
      return `Approval step ${details?.stepNo}${title} became overdue`;
    case 'BUDGET_COMMITTED':
      return `Budget committed to ${details?.costCenter}`;
    case 'PO_ISSUED':
      return `Purchase order ${details?.poNo} issued`;
    case 'GOODS_RECEIVED':
      return `${who} recorded goods receipt ${details?.grnNo}${details?.units ? ` (${details.units} units${details?.damaged ? `, ${details.damaged} damaged` : ''})` : ''}`;
    default:
      return action.toLowerCase().replaceAll('_', ' ');
  }
}

function lineJson(l) {
  return {
    id: l.id,
    lineNo: l.lineNo,
    sku: l.sku,
    productName: l.productName,
    qtyOrdered: l.qtyOrdered,
    qtyReceived: l.qtyReceived,
    backorder: l.qtyOrdered - l.qtyReceived,
    unitPrice: n(l.unitPrice),
    lineTotal: n(l.lineTotal),
    promisedDate: toIsoDate(l.promisedDate),
    revisedDate: toIsoDate(l.revisedDate),
  };
}

export function list(user, q) {
  return withOrg(user.organizationId, async (tx) => {
    const where = q.status ? { status: q.status } : {};
    const [total, rows] = await Promise.all([
      tx.purchaseOrder.count({ where }),
      tx.purchaseOrder.findMany({
        where,
        include: {
          supplier: { select: { name: true } },
          costCenter: { select: { code: true } },
          requisition: { select: { id: true, reqNo: true, requester: { select: { name: true } } } },
          lines: { select: { qtyOrdered: true, qtyReceived: true } },
        },
        orderBy: { issuedAt: 'desc' },
        skip: (q.page - 1) * q.size,
        take: q.size,
      }),
    ]);
    return {
      items: rows.map((po) => {
        const ordered = po.lines.reduce((s, l) => s + l.qtyOrdered, 0);
        const received = po.lines.reduce((s, l) => s + l.qtyReceived, 0);
        return {
          id: po.id,
          poNo: po.poNo,
          status: po.status,
          supplier: po.supplier.name,
          costCenter: po.costCenter.code,
          requisition: { id: po.requisition.id, reqNo: po.requisition.reqNo },
          requester: po.requisition.requester.name,
          total: n(po.total),
          issuedAt: po.issuedAt.toISOString(),
          unitsOrdered: ordered,
          unitsReceived: received,
        };
      }),
      page: q.page,
      size: q.size,
      total,
      totalPages: Math.ceil(total / q.size),
    };
  });
}

export function get(user, id) {
  return withOrg(user.organizationId, (tx) => loadPurchaseOrder(tx, id));
}

/** Full purchase order JSON (lines, receipts, invoices, timeline), inside a transaction. */
async function loadPurchaseOrder(tx, id) {
  const po = await tx.purchaseOrder.findUnique({
    where: { id },
    include: {
      supplier: { select: { name: true, gstin: true, email: true } },
      costCenter: { select: { code: true, name: true } },
      requisition: {
        select: {
          id: true,
          reqNo: true,
          requiredBy: true,
          requester: { select: { id: true, name: true } },
        },
      },
      lines: { orderBy: { lineNo: 'asc' } },
      goodsReceipts: {
        orderBy: { receivedAt: 'asc' },
        include: {
          receivedBy: { select: { name: true } },
          lines: true,
        },
      },
      invoices: {
        orderBy: { issueDate: 'asc' },
        select: {
          id: true,
          invoiceNo: true,
          status: true,
          amount: true,
          issueDate: true,
          dueDate: true,
        },
      },
    },
  });
  if (!po) throw new AppError(ErrorCode.NOT_FOUND, 'Purchase order not found.', 404);

  const events = await tx.auditLog.findMany({
    where: {
      OR: [
        { entity: 'PurchaseOrder', entityId: po.id },
        { entity: 'Requisition', entityId: po.requisition.id },
      ],
    },
    include: { actor: { select: { name: true } } },
    orderBy: { at: 'asc' },
  });
  const lineNoById = new Map(po.lines.map((l) => [l.id, l.lineNo]));

  return {
    id: po.id,
    poNo: po.poNo,
    status: po.status,
    issuedAt: po.issuedAt.toISOString(),
    paymentTermsDays: po.paymentTermsDays,
    deliveryLocation: po.deliveryLocation,
    supplier: po.supplier,
    costCenter: po.costCenter,
    requisition: {
      id: po.requisition.id,
      reqNo: po.requisition.reqNo,
      requiredBy: toIsoDate(po.requisition.requiredBy),
      requester: po.requisition.requester,
    },
    subtotal: n(po.subtotal),
    gst: n(po.gst),
    total: n(po.total),
    lines: po.lines.map(lineJson),
    goodsReceipts: po.goodsReceipts.map((g) => ({
      id: g.id,
      grnNo: g.grnNo,
      receivedAt: g.receivedAt.toISOString(),
      receivedBy: g.receivedBy.name,
      note: g.note,
      damageReportBy: damageReportBy(g.receivedAt).toISOString(),
      lines: g.lines.map((gl) => ({
        lineNo: lineNoById.get(gl.purchaseOrderLineId),
        qtyReceived: gl.qtyReceived,
        qtyDamaged: gl.qtyDamaged,
      })),
    })),
    invoices: po.invoices.map((i) => ({
      id: i.id,
      invoiceNo: i.invoiceNo,
      status: i.status,
      amount: n(i.amount),
      issueDate: toIsoDate(i.issueDate),
      dueDate: toIsoDate(i.dueDate),
    })),
    timeline: events
      // Budget commits are internal bookkeeping; the PO event already covers them.
      .filter((e) => e.action !== 'BUDGET_COMMITTED')
      .map((e) => ({
        at: e.at.toISOString(),
        action: e.action,
        actor: e.actor?.name ?? null,
        label: timelineLabel(e.action, e.details, e.actor?.name),
        comment: e.details?.comment ?? null,
      })),
  };
}

/**
 * Records a goods receipt (GRN). Received units can never take a line above the ordered
 * quantity. Updates the PO status, saves any revised date for units still to come, and
 * matches the PO's open invoices again (a receipt can clear a hold or a backorder).
 */
export function receive(user, poId, body) {
  return withOrg(user.organizationId, async (tx) => {
    const po = await tx.purchaseOrder.findUnique({
      where: { id: poId },
      include: { lines: { orderBy: { lineNo: 'asc' } } },
    });
    if (!po) throw new AppError(ErrorCode.NOT_FOUND, 'Purchase order not found.', 404);
    if (!['ISSUED', 'PARTLY_RECEIVED'].includes(po.status)) {
      throw new AppError(
        ErrorCode.INVALID_STATE,
        po.status === 'RECEIVED'
          ? 'Everything on this purchase order has been received.'
          : `A ${po.status.toLowerCase()} purchase order cannot receive goods.`,
        409,
      );
    }

    const day = today();
    const lineById = new Map(po.lines.map((l) => [l.id, l]));
    const fieldError = (i, field, message) =>
      new AppError(ErrorCode.VALIDATION_ERROR, message, 400, [
        { field: `lines.${i}.${field}`, message },
      ]);

    body.lines.forEach((input, i) => {
      const line = lineById.get(input.poLineId);
      if (!line) throw fieldError(i, 'poLineId', 'A line does not belong to this purchase order.');
      const after = line.qtyReceived + input.qtyReceived;
      if (after > line.qtyOrdered) {
        throw fieldError(
          i,
          'qtyReceived',
          `${line.sku}: receiving ${input.qtyReceived} would make ${after} received, but only ${line.qtyOrdered} were ordered (${line.qtyOrdered - line.qtyReceived} still to come).`,
        );
      }
      if (input.revisedDate) {
        if (after === line.qtyOrdered) {
          throw fieldError(
            i,
            'revisedDate',
            `${line.sku}: nothing is still to come, so no revised date is needed.`,
          );
        }
        if (parseIsoDate(input.revisedDate) < day) {
          throw fieldError(
            i,
            'revisedDate',
            `${line.sku}: the revised date cannot be in the past.`,
          );
        }
      }
    });

    const org = await tx.organization.findUniqueOrThrow({
      where: { id: user.organizationId },
      select: { orgCode: true },
    });
    const grnNo = await nextDocumentNumber(tx, {
      organizationId: user.organizationId,
      orgCode: org.orgCode,
      key: 'GRN',
      year: day.getUTCFullYear(),
    });
    const receivedAt = new Date();
    const received = body.lines.filter((l) => l.qtyReceived > 0);

    const grn = await tx.goodsReceipt.create({
      data: {
        organizationId: user.organizationId,
        grnNo,
        purchaseOrderId: po.id,
        receivedAt,
        receivedById: user.id,
        note: body.note ?? null,
        lines: {
          create: received.map((l) => ({
            organizationId: user.organizationId,
            purchaseOrderLineId: l.poLineId,
            qtyReceived: l.qtyReceived,
            qtyDamaged: l.qtyDamaged,
          })),
        },
      },
    });

    for (const input of body.lines) {
      const line = lineById.get(input.poLineId);
      // Conditional update: a receipt saved at the same moment cannot push a line over ordered.
      const { count } = await tx.purchaseOrderLine.updateMany({
        where: { id: line.id, qtyReceived: { lte: line.qtyOrdered - input.qtyReceived } },
        data: {
          qtyReceived: { increment: input.qtyReceived },
          ...(input.revisedDate && { revisedDate: parseIsoDate(input.revisedDate) }),
        },
      });
      if (count !== 1) {
        throw new AppError(
          ErrorCode.INVALID_STATE,
          'Someone else recorded a receipt for this order just now. Reload and try again.',
          409,
        );
      }
    }

    const lines = await tx.purchaseOrderLine.findMany({ where: { purchaseOrderId: po.id } });
    const status = lines.every((l) => l.qtyReceived === l.qtyOrdered)
      ? 'RECEIVED'
      : 'PARTLY_RECEIVED';
    await tx.purchaseOrder.update({ where: { id: po.id }, data: { status } });

    const units = received.reduce((s, l) => s + l.qtyReceived, 0);
    const damaged = received.reduce((s, l) => s + l.qtyDamaged, 0);
    const revised = body.lines
      .filter((l) => l.revisedDate)
      .map((l) => ({ sku: lineById.get(l.poLineId).sku, revisedDate: l.revisedDate }));
    await audit(tx, {
      organizationId: user.organizationId,
      actorId: user.id,
      action: 'GOODS_RECEIVED',
      entity: 'PurchaseOrder',
      entityId: po.id,
      details: { grnNo, units, damaged, status, ...(revised.length && { revised }) },
    });

    await rematchPurchaseOrderInvoices(tx, po.id, { actorId: user.id });

    const deadline = damageReportBy(receivedAt);
    return {
      goodsReceipt: {
        id: grn.id,
        grnNo,
        receivedAt: receivedAt.toISOString(),
        units,
        damaged,
        damageReportBy: deadline.toISOString(),
        message: `${grnNo} recorded: ${units} unit${units === 1 ? '' : 's'} received${damaged ? `, ${damaged} damaged` : ''}. Report any damage within ${business.damageReportHours} hours.`,
      },
      purchaseOrder: await loadPurchaseOrder(tx, po.id),
    };
  });
}
