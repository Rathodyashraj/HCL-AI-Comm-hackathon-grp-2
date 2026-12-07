import { withOrg } from '../../db/withOrg.js';
import { audit } from '../../utils/audit.js';
import { toIsoDate } from '../../utils/dates.js';
import { AppError, ErrorCode } from '../../utils/errors.js';
import { lineTotal, paiseToNumber } from '../../utils/money.js';
import { TITLE_LABELS } from '../requisitions/approvalRoute.js';
import { computeMatch, rematchInvoice } from './invoiceMatch.js';
import { invoiceTiles } from './summary.js';
import { formatVariance } from './threeWayMatch.js';

const n = paiseToNumber;
const READY = ['MATCHED', 'MATCHED_PARTIAL'];
export const VARIANCE_APPROVER_TITLE = 'FINANCE_CONTROLLER';

const notFound = () => new AppError(ErrorCode.NOT_FOUND, 'Invoice not found.', 404);

const ACTION_LABELS = {
  QUERY_SUPPLIER: 'Query sent to supplier',
  REQUEST_CREDIT_NOTE: 'Credit note requested',
  ACCEPT_VARIANCE: 'Price variance accepted',
};

async function me(tx, user) {
  return tx.user.findUniqueOrThrow({
    where: { id: user.id },
    select: { id: true, name: true, title: true, roles: true },
  });
}

/** Invoice JSON with per-line checks from a fresh match. */
async function toInvoiceJson(tx, invoice, caller) {
  const { result, productNames } = await computeMatch(tx, invoice.id);
  const resolutions = Array.isArray(invoice.resolution) ? invoice.resolution : [];
  const priceHold = result.lines.some((l) => !l.withinTolerance);
  const isFinance = caller.roles.includes('FINANCE');
  return {
    id: invoice.id,
    invoiceNo: invoice.invoiceNo,
    supplier: invoice.supplier.name,
    purchaseOrder: { id: invoice.purchaseOrder.id, poNo: invoice.purchaseOrder.poNo },
    issueDate: toIsoDate(invoice.issueDate),
    dueDate: toIsoDate(invoice.dueDate),
    subtotal: n(invoice.subtotal),
    gst: n(invoice.gst),
    amount: n(invoice.amount),
    status: invoice.status,
    varianceBp: invoice.varianceBp,
    varianceText: invoice.varianceBp ? formatVariance(invoice.varianceBp) : null,
    holdReason: invoice.holdReason,
    lines: result.lines.map((l) => ({
      sku: l.sku,
      productName: productNames.get(l.sku),
      poQty: l.qtyOrdered,
      received: l.qtyReceived,
      goodReceived: l.goodReceived,
      invoiced: l.quantity,
      backorder: l.backorder,
      poUnitPrice: n(l.poUnitPrice),
      unitPrice: n(l.unitPrice),
      lineTotal: n(lineTotal(l.unitPrice, l.quantity)),
      varianceText: formatVariance(l.varianceBp),
      priceOk: l.priceOk,
      withinTolerance: l.withinTolerance,
      qtyOk: l.qtyOk,
    })),
    resolutions: resolutions.map((r) => ({ ...r, label: ACTION_LABELS[r.action] ?? r.action })),
    releasedAt: invoice.releasedAt?.toISOString() ?? null,
    releasedBy: invoice.releasedBy?.name ?? null,
    canRelease: isFinance && READY.includes(invoice.status),
    canResolve: invoice.status === 'ON_HOLD',
    canAcceptVariance:
      invoice.status === 'ON_HOLD' && priceHold && caller.title === VARIANCE_APPROVER_TITLE,
  };
}

const invoiceInclude = {
  supplier: { select: { name: true } },
  purchaseOrder: { select: { id: true, poNo: true } },
  releasedBy: { select: { name: true } },
};

export function list(user, q) {
  return withOrg(user.organizationId, async (tx) => {
    const caller = await me(tx, user);
    const where =
      q.status === 'OPEN' ? { status: { not: 'RELEASED' } } : q.status ? { status: q.status } : {};
    const [total, rows] = await Promise.all([
      tx.invoice.count({ where }),
      tx.invoice.findMany({
        where,
        include: invoiceInclude,
        orderBy: [{ dueDate: 'asc' }, { invoiceNo: 'asc' }],
        skip: (q.page - 1) * q.size,
        take: q.size,
      }),
    ]);
    const items = [];
    for (const row of rows) items.push(await toInvoiceJson(tx, row, caller));
    return { items, page: q.page, size: q.size, total, totalPages: Math.ceil(total / q.size) };
  });
}

export function summary(user) {
  return withOrg(user.organizationId, async (tx) => {
    const invoices = await tx.invoice.findMany({
      where: { status: { not: 'RELEASED' } },
      select: { status: true, amount: true, dueDate: true },
    });
    const t = invoiceTiles(invoices);
    return {
      open: n(t.open),
      readyToPay: n(t.readyToPay),
      onHold: n(t.onHold),
      nextDue: toIsoDate(t.nextDue),
      counts: t.counts,
    };
  });
}

export function get(user, id) {
  return withOrg(user.organizationId, async (tx) => {
    const invoice = await tx.invoice.findUnique({ where: { id }, include: invoiceInclude });
    if (!invoice) throw notFound();
    return toInvoiceJson(tx, invoice, await me(tx, user));
  });
}

/** Releases a matched invoice for payment (sandbox: no money moves). */
export function release(user, id) {
  return withOrg(user.organizationId, async (tx) => {
    const existing = await tx.invoice.findUnique({ where: { id } });
    if (!existing) throw notFound();
    if (existing.status === 'RELEASED') {
      throw new AppError(ErrorCode.INVALID_STATE, 'This invoice has already been released.', 409);
    }
    // Match again so a release never relies on an out-of-date result.
    const fresh = await rematchInvoice(tx, id, { actorId: user.id });
    if (!READY.includes(fresh.status)) {
      throw new AppError(
        ErrorCode.INVALID_STATE,
        `This invoice is on hold and cannot be released. ${fresh.holdReason ?? ''}`.trim(),
        409,
      );
    }
    const claimed = await tx.invoice.updateMany({
      where: { id, status: { in: READY } },
      data: { status: 'RELEASED', releasedAt: new Date(), releasedById: user.id },
    });
    if (claimed.count !== 1) {
      throw new AppError(ErrorCode.INVALID_STATE, 'This invoice has already been released.', 409);
    }
    await audit(tx, {
      organizationId: user.organizationId,
      actorId: user.id,
      action: 'INVOICE_RELEASED',
      entity: 'Invoice',
      entityId: id,
      details: { invoiceNo: existing.invoiceNo, amount: existing.amount },
    });
    const invoice = await tx.invoice.findUniqueOrThrow({ where: { id }, include: invoiceInclude });
    return toInvoiceJson(tx, invoice, await me(tx, user));
  });
}

/**
 * Acts on a held invoice. Query supplier and credit note requests are logged and the
 * invoice stays on hold. Accept variance (Finance controller only) records who and why,
 * then matches again, which makes the invoice releasable if price was the only problem.
 */
export function resolve(user, id, { action, note }) {
  return withOrg(user.organizationId, async (tx) => {
    const invoice = await tx.invoice.findUnique({ where: { id } });
    if (!invoice) throw notFound();
    if (invoice.status !== 'ON_HOLD') {
      throw new AppError(ErrorCode.INVALID_STATE, 'Only an invoice on hold can be resolved.', 409);
    }
    const caller = await me(tx, user);

    if (action === 'ACCEPT_VARIANCE') {
      if (caller.title !== VARIANCE_APPROVER_TITLE) {
        throw new AppError(
          ErrorCode.FORBIDDEN,
          `Only the ${TITLE_LABELS[VARIANCE_APPROVER_TITLE]} can accept a price variance.`,
          403,
        );
      }
      const { result } = await computeMatch(tx, id);
      if (!result.lines.some((l) => !l.withinTolerance)) {
        throw new AppError(
          ErrorCode.INVALID_STATE,
          'This invoice has no price variance to accept. It is on hold for quantity.',
          409,
        );
      }
    }

    const entry = {
      action,
      note,
      by: { id: caller.id, name: caller.name, title: caller.title },
      at: new Date().toISOString(),
    };
    const history = Array.isArray(invoice.resolution) ? invoice.resolution : [];
    await tx.invoice.update({ where: { id }, data: { resolution: [...history, entry] } });
    await audit(tx, {
      organizationId: user.organizationId,
      actorId: user.id,
      action: `INVOICE_${action}`,
      entity: 'Invoice',
      entityId: id,
      details: { invoiceNo: invoice.invoiceNo, note },
    });
    if (action === 'ACCEPT_VARIANCE') await rematchInvoice(tx, id, { actorId: user.id });

    const updated = await tx.invoice.findUniqueOrThrow({ where: { id }, include: invoiceInclude });
    return toInvoiceJson(tx, updated, caller);
  });
}
