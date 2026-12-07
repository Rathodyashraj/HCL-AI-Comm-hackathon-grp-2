import { withOrg } from '../../db/withOrg.js';
import { business } from '../../config/business.js';
import { audit } from '../../utils/audit.js';
import { addDays, parseIsoDate, toIsoDate } from '../../utils/dates.js';
import { AppError, ErrorCode } from '../../utils/errors.js';
import { formatINR, paiseToNumber } from '../../utils/money.js';
import { nextDocumentNumber } from '../../utils/numbering.js';
import { loadPricingContext } from '../catalog/priceBook.js';
import { notifyUsers, usersWithTitle } from '../notifications/notify.js';
import { createFromRequisition } from '../purchasing/purchaseOrder.service.js';
import { TITLE_LABELS } from './approvalRoute.js';
import { buildPreview, previewToJson } from './preview.js';

const EDITABLE = ['DRAFT', 'CHANGES_REQUESTED'];
const STAFF_ROLES = ['APPROVER', 'MANAGER', 'FINANCE', 'ADMIN'];

const notFound = () => new AppError(ErrorCode.NOT_FOUND, 'Requisition not found.', 404);

export const detailInclude = {
  requester: { select: { id: true, name: true } },
  costCenter: { select: { id: true, code: true, name: true } },
  lines: { orderBy: { lineNo: 'asc' } },
  approvalSteps: {
    orderBy: [{ round: 'asc' }, { stepNo: 'asc' }],
    include: { approver: { select: { id: true, name: true } } },
  },
  purchaseOrders: { select: { id: true, poNo: true, status: true } },
};

// ---------- JSON shapes ----------

export function toRequisitionJson(r, user) {
  const n = paiseToNumber;
  const mine = r.requesterId === user.id;
  const currentRound = r.approvalSteps.filter((s) => s.round === r.submissionRound);
  const openStep = currentRound.find((s) => s.status === 'OPEN');
  return {
    id: r.id,
    reqNo: r.reqNo,
    status: r.status,
    requester: r.requester,
    costCenter: r.costCenter,
    deliveryLocation: r.deliveryLocation,
    requiredBy: toIsoDate(r.requiredBy),
    justification: r.justification,
    subtotal: n(r.subtotal),
    gst: n(r.gst),
    total: n(r.total),
    hasOffContract: r.hasOffContract,
    autoApproved: r.autoApproved,
    approvalRuleVersion: r.approvalRuleVersion,
    submissionRound: r.submissionRound,
    submittedAt: r.submittedAt?.toISOString() ?? null,
    decidedAt: r.decidedAt?.toISOString() ?? null,
    createdAt: r.createdAt.toISOString(),
    lines: r.lines.map((l) => ({
      lineNo: l.lineNo,
      sku: l.sku,
      productName: l.productName,
      quantity: l.quantity,
      unitPrice: n(l.unitPrice),
      listUnitPrice: n(l.listUnitPrice),
      lineTotal: n(l.lineTotal),
      onContract: l.onContract,
      shipNowQty: l.shipNowQty,
      shipLaterQty: l.shipLaterQty,
      laterDate: toIsoDate(l.laterDate),
    })),
    approvalSteps: r.approvalSteps.map((s) => ({
      id: s.id,
      round: s.round,
      stepNo: s.stepNo,
      title: s.approverTitle,
      label: TITLE_LABELS[s.approverTitle] ?? s.approverTitle,
      status: s.status,
      approver: s.approver,
      comment: s.comment,
      openedAt: s.openedAt?.toISOString() ?? null,
      dueAt: s.dueAt?.toISOString() ?? null,
      decidedAt: s.decidedAt?.toISOString() ?? null,
      overdue: s.overdue,
    })),
    currentStep: openStep
      ? {
          stepNo: openStep.stepNo,
          of: currentRound.length,
          title: openStep.approverTitle,
          label: TITLE_LABELS[openStep.approverTitle],
        }
      : null,
    purchaseOrders: r.purchaseOrders,
    canEdit: mine && EDITABLE.includes(r.status),
    canSubmit: mine && EDITABLE.includes(r.status),
    canDelete: mine && r.status === 'DRAFT',
  };
}

/** Requisition line rows from a preview (prices and split delivery snapshot). */
function lineRows(preview, organizationId) {
  return preview.priced.lines.map((l, i) => ({
    organizationId,
    lineNo: i + 1,
    sku: l.sku,
    productName: l.name,
    quantity: l.quantity,
    unitPrice: l.unitPrice,
    listUnitPrice: l.listUnitPrice,
    lineTotal: l.lineTotal,
    onContract: l.onContract,
    shipNowQty: preview.splits[i].shipNowQty,
    shipLaterQty: preview.splits[i].shipLaterQty,
    laterDate: preview.splits[i].laterDate,
  }));
}

const totalsFrom = (preview) => ({
  subtotal: preview.priced.subtotal,
  gst: preview.priced.gst,
  total: preview.priced.total,
  hasOffContract: preview.priced.hasOffContract,
});

// ---------- helpers ----------

function assertRequiredBy(date, ctx) {
  if (date < ctx.day) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      'The required-by date cannot be in the past.',
      400,
      [{ field: 'requiredBy', message: 'The required-by date cannot be in the past.' }],
    );
  }
}

async function cartLines(tx, user) {
  const cart = await tx.cart.findUnique({
    where: { userId: user.id },
    include: { items: { orderBy: { addedAt: 'asc' } } },
  });
  const lines = (cart?.items ?? []).map((i) => ({ sku: i.sku, quantity: i.quantity }));
  if (lines.length === 0) {
    throw new AppError(
      ErrorCode.CART_EMPTY,
      'Your cart is empty. Add items before creating a requisition.',
      400,
    );
  }
  return { cart, lines };
}

async function ownRequisition(tx, user, id) {
  const r = await tx.requisition.findFirst({
    where: { id, requesterId: user.id },
    include: { lines: { orderBy: { lineNo: 'asc' } } },
  });
  if (!r) throw notFound();
  return r;
}

const linesOf = (r) => r.lines.map((l) => ({ sku: l.sku, quantity: l.quantity }));

async function loadDetail(tx, user, id) {
  const r = await tx.requisition.findUnique({ where: { id }, include: detailInclude });
  // Buyers see only their own requisitions; approvers, finance and admins see the company's.
  const staff = STAFF_ROLES.some((role) => user.roles.includes(role));
  if (!r || (r.requesterId !== user.id && !staff)) throw notFound();
  return toRequisitionJson(r, user);
}

// ---------- queries ----------

export function formOptions(user) {
  return withOrg(user.organizationId, async (tx) => {
    const ctx = await loadPricingContext(tx, user.organizationId);
    const [me, costCenters, org, recent] = await Promise.all([
      tx.user.findUnique({ where: { id: user.id }, select: { costCenterId: true } }),
      tx.costCenter.findMany({ orderBy: { code: 'asc' } }),
      tx.organization.findUnique({ where: { id: user.organizationId }, select: { address: true } }),
      tx.purchaseOrder.findMany({
        select: { deliveryLocation: true },
        distinct: ['deliveryLocation'],
        orderBy: { issuedAt: 'desc' },
        take: 10,
      }),
    ]);
    const locations = [...new Set([...recent.map((p) => p.deliveryLocation), org.address])];
    return {
      today: toIsoDate(ctx.day),
      defaultRequiredBy: toIsoDate(addDays(ctx.day, 14)),
      defaultCostCenterId: me?.costCenterId ?? costCenters[0]?.id ?? null,
      costCenters: costCenters.map((c) => ({
        id: c.id,
        code: c.code,
        name: c.name,
        remaining: paiseToNumber(c.annualBudget - c.spent),
      })),
      locations,
    };
  });
}

export function list(user, q) {
  return withOrg(user.organizationId, async (tx) => {
    const where = { requesterId: user.id, ...(q.status && { status: q.status }) };
    const [total, rows] = await Promise.all([
      tx.requisition.count({ where }),
      tx.requisition.findMany({
        where,
        include: {
          costCenter: { select: { code: true } },
          _count: { select: { lines: true } },
          approvalSteps: { where: { status: 'OPEN' }, select: { approverTitle: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (q.page - 1) * q.size,
        take: q.size,
      }),
    ]);
    return {
      items: rows.map((r) => ({
        id: r.id,
        reqNo: r.reqNo,
        status: r.status,
        costCenter: r.costCenter.code,
        lineCount: r._count.lines,
        subtotal: paiseToNumber(r.subtotal),
        total: paiseToNumber(r.total),
        requiredBy: toIsoDate(r.requiredBy),
        createdAt: r.createdAt.toISOString(),
        submittedAt: r.submittedAt?.toISOString() ?? null,
        waitingFor: r.approvalSteps[0] ? TITLE_LABELS[r.approvalSteps[0].approverTitle] : null,
      })),
      page: q.page,
      size: q.size,
      total,
      totalPages: Math.ceil(total / q.size),
    };
  });
}

export function get(user, id) {
  return withOrg(user.organizationId, (tx) => loadDetail(tx, user, id));
}

/** Preview of the cart before a requisition exists (the New requisition page). */
export function previewFromCart(user, input) {
  return withOrg(user.organizationId, async (tx) => {
    const ctx = await loadPricingContext(tx, user.organizationId);
    const { lines } = await cartLines(tx, user);
    const preview = await buildPreview(tx, ctx, {
      lines,
      costCenterId: input.costCenterId,
      deliveryLocation: input.deliveryLocation,
      requiredBy: input.requiredBy ? parseIsoDate(input.requiredBy) : undefined,
    });
    return previewToJson(preview);
  });
}

/** Preview of an existing draft or sent-back requisition, priced fresh. */
export function previewExisting(user, id) {
  return withOrg(user.organizationId, async (tx) => {
    const r = await ownRequisition(tx, user, id);
    const ctx = await loadPricingContext(tx, user.organizationId);
    const preview = await buildPreview(tx, ctx, {
      lines: linesOf(r),
      costCenterId: r.costCenterId,
      deliveryLocation: r.deliveryLocation,
      requiredBy: r.requiredBy,
    });
    return previewToJson(preview);
  });
}

// ---------- changes ----------

/** Creates a DRAFT from the cart (the cart is then emptied). Over-budget drafts are allowed. */
export function createFromCart(user, input) {
  return withOrg(user.organizationId, async (tx) => {
    const ctx = await loadPricingContext(tx, user.organizationId);
    const requiredBy = parseIsoDate(input.requiredBy);
    assertRequiredBy(requiredBy, ctx);
    const { cart, lines } = await cartLines(tx, user);
    const preview = await buildPreview(tx, ctx, { ...input, requiredBy, lines });

    const r = await tx.requisition.create({
      data: {
        organizationId: user.organizationId,
        requesterId: user.id,
        costCenterId: input.costCenterId,
        deliveryLocation: input.deliveryLocation,
        requiredBy,
        justification: input.justification,
        status: 'DRAFT',
        ...totalsFrom(preview),
        lines: { create: lineRows(preview, user.organizationId) },
      },
    });
    await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
    await audit(tx, {
      organizationId: user.organizationId,
      actorId: user.id,
      action: 'REQUISITION_CREATED',
      entity: 'Requisition',
      entityId: r.id,
      details: { subtotal: preview.priced.subtotal, lines: lines.length },
    });
    return loadDetail(tx, user, r.id);
  });
}

/** Edits a draft or a sent-back requisition; prices are refreshed. */
export function update(user, id, changes) {
  return withOrg(user.organizationId, async (tx) => {
    const r = await ownRequisition(tx, user, id);
    if (!EDITABLE.includes(r.status)) {
      throw new AppError(
        ErrorCode.INVALID_STATE,
        `A ${r.status.toLowerCase()} requisition cannot be changed.`,
        409,
      );
    }
    const ctx = await loadPricingContext(tx, user.organizationId);
    const requiredBy = changes.requiredBy ? parseIsoDate(changes.requiredBy) : r.requiredBy;
    if (changes.requiredBy) assertRequiredBy(requiredBy, ctx);
    const header = {
      costCenterId: changes.costCenterId ?? r.costCenterId,
      deliveryLocation: changes.deliveryLocation ?? r.deliveryLocation,
      justification: changes.justification ?? r.justification,
      requiredBy,
    };
    const lines = changes.lines ?? linesOf(r);
    const preview = await buildPreview(tx, ctx, { ...header, lines });

    await tx.requisitionLine.deleteMany({ where: { requisitionId: r.id } });
    await tx.requisition.update({
      where: { id: r.id },
      data: {
        ...header,
        ...totalsFrom(preview),
        lines: { create: lineRows(preview, user.organizationId) },
      },
    });
    await audit(tx, {
      organizationId: user.organizationId,
      actorId: user.id,
      action: 'REQUISITION_UPDATED',
      entity: 'Requisition',
      entityId: r.id,
      details: { changed: Object.keys(changes) },
    });
    return loadDetail(tx, user, r.id);
  });
}

/** Deletes a draft that was never submitted. */
export function remove(user, id) {
  return withOrg(user.organizationId, async (tx) => {
    const r = await ownRequisition(tx, user, id);
    if (r.status !== 'DRAFT') {
      throw new AppError(ErrorCode.INVALID_STATE, 'Only a draft can be deleted.', 409);
    }
    await tx.requisition.delete({ where: { id: r.id } });
    await audit(tx, {
      organizationId: user.organizationId,
      actorId: user.id,
      action: 'REQUISITION_DELETED',
      entity: 'Requisition',
      entityId: r.id,
    });
  });
}

/**
 * Submits a draft or a sent-back requisition. Re-checks prices and budget, then either
 * builds the approval steps or auto-approves. Everything happens in one transaction:
 * if any check fails nothing is saved (and no requisition number is used up).
 */
export function submit(user, id) {
  return withOrg(user.organizationId, async (tx) => {
    const r = await ownRequisition(tx, user, id);
    if (!EDITABLE.includes(r.status)) {
      throw new AppError(
        ErrorCode.INVALID_STATE,
        `This requisition is already ${r.status.toLowerCase()}.`,
        409,
      );
    }
    const ctx = await loadPricingContext(tx, user.organizationId);
    const preview = await buildPreview(tx, ctx, {
      lines: linesOf(r),
      costCenterId: r.costCenterId,
      deliveryLocation: r.deliveryLocation,
      requiredBy: r.requiredBy,
    });
    const [blocker] = preview.blockers;
    if (blocker) {
      const status = blocker.code === ErrorCode.BUDGET_EXCEEDED ? 422 : 400;
      throw new AppError(blocker.code, blocker.message, status);
    }

    // Claim the requisition so a double click cannot submit it twice.
    const claimed = await tx.requisition.updateMany({
      where: { id: r.id, status: { in: EDITABLE } },
      data: { status: 'SUBMITTED' },
    });
    if (claimed.count !== 1) {
      throw new AppError(ErrorCode.INVALID_STATE, 'This requisition was submitted already.', 409);
    }

    const org = await tx.organization.findUnique({
      where: { id: user.organizationId },
      select: { orgCode: true },
    });
    const reqNo =
      r.reqNo ??
      (await nextDocumentNumber(tx, {
        organizationId: user.organizationId,
        orgCode: org.orgCode,
        key: 'REQ',
        year: ctx.day.getUTCFullYear(),
      }));
    const round = r.submissionRound + 1;
    const now = new Date();
    const { route } = preview;

    // Any step still waiting from an earlier round is closed.
    await tx.approvalStep.updateMany({
      where: { requisitionId: r.id, status: { in: ['OPEN', 'WAITING'] } },
      data: { status: 'CANCELED' },
    });
    await tx.requisitionLine.deleteMany({ where: { requisitionId: r.id } });

    const updated = await tx.requisition.update({
      where: { id: r.id },
      data: {
        reqNo,
        ...totalsFrom(preview),
        approvalRuleVersion: route.version,
        submissionRound: round,
        submittedAt: now,
        lines: { create: lineRows(preview, user.organizationId) },
        ...(route.autoApprove
          ? { status: 'APPROVED', autoApproved: true, decidedAt: now }
          : {
              autoApproved: false,
              decidedAt: null,
              approvalSteps: {
                create: route.steps.map((title, i) => ({
                  organizationId: user.organizationId,
                  round,
                  stepNo: i + 1,
                  approverTitle: title,
                  status: i === 0 ? 'OPEN' : 'WAITING',
                  openedAt: i === 0 ? now : null,
                  dueAt:
                    i === 0
                      ? new Date(now.getTime() + business.approvalDueHours * 60 * 60 * 1000)
                      : null,
                })),
              },
            }),
      },
    });

    await audit(tx, {
      organizationId: user.organizationId,
      actorId: user.id,
      action: route.autoApprove ? 'REQUISITION_AUTO_APPROVED' : 'REQUISITION_SUBMITTED',
      entity: 'Requisition',
      entityId: r.id,
      details: { reqNo, round, subtotal: preview.priced.subtotal, route: route.steps },
    });

    if (route.autoApprove) {
      await createFromRequisition(tx, updated, { actorId: user.id });
    } else {
      const approvers = await usersWithTitle(tx, {
        organizationId: user.organizationId,
        title: route.steps[0],
        excludeUserId: user.id,
      });
      const requester = await tx.user.findUnique({
        where: { id: user.id },
        select: { name: true },
      });
      await notifyUsers(tx, {
        organizationId: user.organizationId,
        userIds: approvers,
        type: 'APPROVAL_REQUESTED',
        message: `${reqNo} from ${requester.name} (${formatINR(preview.priced.subtotal)} excl. GST) needs your approval.`,
        link: `/approvals`,
      });
    }
    return loadDetail(tx, user, r.id);
  });
}
