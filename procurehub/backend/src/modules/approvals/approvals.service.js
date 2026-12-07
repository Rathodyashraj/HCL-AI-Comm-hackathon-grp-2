import { withOrg } from '../../db/withOrg.js';
import { business } from '../../config/business.js';
import { audit } from '../../utils/audit.js';
import { formatDay, today } from '../../utils/dates.js';
import { AppError, ErrorCode } from '../../utils/errors.js';
import { formatINR, paiseToNumber } from '../../utils/money.js';
import { notifyUsers, usersWithTitle } from '../notifications/notify.js';
import { createFromRequisition } from '../purchasing/purchaseOrder.service.js';
import { TITLE_LABELS } from '../requisitions/approvalRoute.js';
import { budgetExceededMessage, checkBudget } from '../requisitions/budget.js';
import { findDuplicateOrders } from '../requisitions/duplicates.js';
import { detailInclude, toRequisitionJson } from '../requisitions/requisitions.service.js';

const HOUR_MS = 60 * 60 * 1000;
const notFound = () => new AppError(ErrorCode.NOT_FOUND, 'Approval not found.', 404);

/** The caller's approver title, read fresh from the database (titles can change). */
async function myTitle(tx, user) {
  const me = await tx.user.findUnique({ where: { id: user.id }, select: { title: true } });
  return me?.title ?? null;
}

const stepCountsBy = async (tx, steps) => {
  if (steps.length === 0) return new Map();
  const rows = await tx.approvalStep.groupBy({
    by: ['requisitionId', 'round'],
    where: { requisitionId: { in: [...new Set(steps.map((s) => s.requisitionId))] } },
    _count: { _all: true },
  });
  return new Map(rows.map((r) => [`${r.requisitionId}:${r.round}`, r._count._all]));
};

// ---------- inbox ----------

export function inbox(user, q) {
  return withOrg(user.organizationId, async (tx) => {
    const title = await myTitle(tx, user);
    const where =
      q.status === 'OPEN'
        ? {
            approverTitle: title ?? undefined,
            status: 'OPEN',
            requisition: { status: 'SUBMITTED' },
          }
        : { approverId: user.id, status: { in: ['APPROVED', 'REJECTED', 'SENT_BACK'] } };
    if (q.status === 'OPEN' && !title) {
      return { items: [], page: q.page, size: q.size, total: 0, totalPages: 0, title: null };
    }

    const [total, steps] = await Promise.all([
      tx.approvalStep.count({ where }),
      tx.approvalStep.findMany({
        where,
        include: {
          requisition: {
            include: {
              requester: { select: { id: true, name: true } },
              costCenter: true,
              _count: { select: { lines: true } },
            },
          },
        },
        orderBy: q.status === 'OPEN' ? { openedAt: 'asc' } : { decidedAt: 'desc' },
        skip: (q.page - 1) * q.size,
        take: q.size,
      }),
    ]);
    const counts = await stepCountsBy(tx, steps);
    const now = Date.now();

    return {
      title,
      titleLabel: title ? TITLE_LABELS[title] : null,
      items: steps.map((s) => {
        const r = s.requisition;
        const budget = checkBudget({
          annualBudget: r.costCenter.annualBudget,
          spent: r.costCenter.spent,
          amount: r.subtotal,
        });
        return {
          id: s.id,
          status: s.status,
          stepNo: s.stepNo,
          of: counts.get(`${s.requisitionId}:${s.round}`) ?? s.stepNo,
          title: s.approverTitle,
          label: TITLE_LABELS[s.approverTitle],
          requisition: {
            id: r.id,
            reqNo: r.reqNo,
            status: r.status,
            requester: r.requester.name,
            costCenter: r.costCenter.code,
            lineCount: r._count.lines,
            subtotal: paiseToNumber(r.subtotal),
            total: paiseToNumber(r.total),
            hasOffContract: r.hasOffContract,
          },
          withinBudget: budget.withinBudget,
          openedAt: s.openedAt?.toISOString() ?? null,
          dueAt: s.dueAt?.toISOString() ?? null,
          hoursWaiting: s.openedAt ? Math.floor((now - s.openedAt.getTime()) / HOUR_MS) : null,
          overdue:
            s.overdue || (s.status === 'OPEN' && s.dueAt !== null && s.dueAt.getTime() < now),
          decision:
            s.status === 'OPEN'
              ? null
              : { status: s.status, comment: s.comment, decidedAt: s.decidedAt?.toISOString() },
          ownRequisition: r.requesterId === user.id,
        };
      }),
      page: q.page,
      size: q.size,
      total,
      totalPages: Math.ceil(total / q.size),
    };
  });
}

// ---------- detail with checks ----------

/** Check cards for the approver, from the submitted amounts and the budget as it is now. */
async function checksFor(tx, r) {
  const day = today();
  const budget = checkBudget({
    annualBudget: r.costCenter.annualBudget,
    spent: r.costCenter.spent,
    amount: r.subtotal,
  });
  const lateLines = r.lines.filter((l) => l.laterDate && l.laterDate > r.requiredBy);
  const splitLines = r.lines.filter((l) => l.shipLaterQty > 0);
  const duplicates = await findDuplicateOrders(tx, {
    organizationId: r.organizationId,
    deliveryLocation: r.deliveryLocation,
    lines: r.lines.map((l) => ({ sku: l.sku, quantity: l.quantity })),
    today: day,
  });
  const offContract = r.lines.filter((l) => !l.onContract);

  return {
    budget: {
      ok: budget.withinBudget,
      remaining: paiseToNumber(budget.remaining),
      after: paiseToNumber(budget.after),
      message: budget.withinBudget
        ? `Within budget: ${formatINR(budget.remaining)} left in ${r.costCenter.code}, ${formatINR(budget.after)} after this order.`
        : budgetExceededMessage({
            amount: r.subtotal,
            remaining: budget.remaining,
            costCenterCode: r.costCenter.code,
          }),
    },
    contract: {
      ok: offContract.length === 0,
      message:
        offContract.length === 0
          ? 'All items are on contract.'
          : `Not on contract: ${offContract.map((l) => l.sku).join(', ')} (bought at list price).`,
    },
    delivery: {
      ok: lateLines.length === 0,
      message:
        lateLines.length > 0
          ? `${lateLines.map((l) => `${l.shipLaterQty} × ${l.sku} arrive ${formatDay(l.laterDate)}`).join('; ')}: after the required-by date of ${formatDay(r.requiredBy)}.`
          : splitLines.length > 0
            ? `Split delivery, all before ${formatDay(r.requiredBy)}: ${splitLines.map((l) => `${l.shipLaterQty} × ${l.sku} on ${formatDay(l.laterDate)}`).join('; ')}.`
            : `Everything ships from stock, before ${formatDay(r.requiredBy)}.`,
    },
    duplicates: {
      ok: duplicates.length === 0,
      poNos: duplicates.map((d) => d.poNo),
      message:
        duplicates.length === 0
          ? 'No similar order in the last 30 days.'
          : `Possible duplicate of ${duplicates.map((d) => `${d.poNo} (${formatDay(d.issuedAt)})`).join(', ')}: same items, quantities and delivery location.`,
    },
  };
}

export function get(user, stepId) {
  return withOrg(user.organizationId, async (tx) => {
    const title = await myTitle(tx, user);
    const step = await tx.approvalStep.findUnique({ where: { id: stepId } });
    if (!step || (step.approverTitle !== title && step.approverId !== user.id)) throw notFound();

    const r = await tx.requisition.findUniqueOrThrow({
      where: { id: step.requisitionId },
      include: { ...detailInclude, costCenter: true },
    });
    const ownRequisition = r.requesterId === user.id;
    const requisition = toRequisitionJson(
      {
        ...r,
        costCenter: { id: r.costCenter.id, code: r.costCenter.code, name: r.costCenter.name },
      },
      user,
    );
    return {
      step: {
        id: step.id,
        round: step.round,
        stepNo: step.stepNo,
        of: requisition.approvalSteps.filter((s) => s.round === step.round).length,
        title: step.approverTitle,
        label: TITLE_LABELS[step.approverTitle],
        status: step.status,
        openedAt: step.openedAt?.toISOString() ?? null,
        dueAt: step.dueAt?.toISOString() ?? null,
        overdue: step.overdue,
      },
      requisition,
      checks: await checksFor(tx, r),
      canDecide: step.status === 'OPEN' && step.approverTitle === title && !ownRequisition,
      cannotDecideReason: ownRequisition ? 'You cannot approve your own requisition.' : null,
    };
  });
}

// ---------- decisions ----------

const DECIDED_STATUS = { APPROVE: 'APPROVED', REJECT: 'REJECTED', SEND_BACK: 'SENT_BACK' };

/**
 * Approve, reject or send back one step. Runs in one transaction: the step, the next step,
 * the requisition, the PO (on the last approval), notifications and the audit row.
 */
export function decide(user, stepId, { decision, comment }) {
  return withOrg(user.organizationId, async (tx) => {
    const title = await myTitle(tx, user);
    const step = await tx.approvalStep.findUnique({
      where: { id: stepId },
      include: {
        requisition: { include: { requester: { select: { id: true, name: true } } } },
      },
    });
    if (!step) throw notFound();
    const r = step.requisition;

    if (step.approverTitle !== title) {
      throw new AppError(
        ErrorCode.FORBIDDEN,
        `This approval is for the ${TITLE_LABELS[step.approverTitle]}.`,
        403,
      );
    }
    if (r.requesterId === user.id) {
      throw new AppError(ErrorCode.SELF_APPROVAL, 'You cannot approve your own requisition.', 403);
    }
    if (step.status === 'WAITING') {
      throw new AppError(
        ErrorCode.INVALID_STATE,
        'This step is not open yet: an earlier approver has not decided.',
        409,
      );
    }

    // Claim the step: only one decision can win, even with two clicks at once.
    const now = new Date();
    const claimed = await tx.approvalStep.updateMany({
      where: { id: step.id, status: 'OPEN' },
      data: {
        status: DECIDED_STATUS[decision],
        approverId: user.id,
        comment: comment ?? null,
        decidedAt: now,
      },
    });
    if (claimed.count !== 1 || r.status !== 'SUBMITTED') {
      throw new AppError(ErrorCode.INVALID_STATE, 'This approval has already been decided.', 409);
    }

    const me = await tx.user.findUnique({ where: { id: user.id }, select: { name: true } });
    const label = TITLE_LABELS[step.approverTitle];
    const roundSteps = await tx.approvalStep.findMany({
      where: { requisitionId: r.id, round: step.round },
      orderBy: { stepNo: 'asc' },
    });
    const next = roundSteps.find((s) => s.stepNo === step.stepNo + 1);

    await audit(tx, {
      organizationId: r.organizationId,
      actorId: user.id,
      action: `APPROVAL_${DECIDED_STATUS[decision]}`,
      entity: 'Requisition',
      entityId: r.id,
      details: { stepNo: step.stepNo, round: step.round, title: step.approverTitle, comment },
    });

    let message;
    if (decision === 'APPROVE' && next) {
      await tx.approvalStep.update({
        where: { id: next.id },
        data: {
          status: 'OPEN',
          openedAt: now,
          dueAt: new Date(now.getTime() + business.approvalDueHours * HOUR_MS),
        },
      });
      await notifyUsers(tx, {
        organizationId: r.organizationId,
        userIds: await usersWithTitle(tx, {
          organizationId: r.organizationId,
          title: next.approverTitle,
          excludeUserId: r.requesterId,
        }),
        type: 'APPROVAL_REQUESTED',
        message: `${r.reqNo} from ${r.requester.name} (${formatINR(r.subtotal)} excl. GST) needs your approval. ${label} ${me.name} approved step ${step.stepNo}.`,
        link: '/approvals',
      });
      message = `${me.name} (${label}) approved ${r.reqNo}. It is now with the ${TITLE_LABELS[next.approverTitle]}.`;
    } else if (decision === 'APPROVE') {
      await tx.requisition.update({
        where: { id: r.id },
        data: { status: 'APPROVED', decidedAt: now },
      });
      // Commits the budget and issues the PO(s); its own notification tells the requester.
      await createFromRequisition(tx, r, { actorId: user.id });
    } else {
      await tx.approvalStep.updateMany({
        where: { requisitionId: r.id, round: step.round, status: 'WAITING' },
        data: { status: 'CANCELED' },
      });
      await tx.requisition.update({
        where: { id: r.id },
        data:
          decision === 'REJECT'
            ? { status: 'REJECTED', decidedAt: now }
            : { status: 'CHANGES_REQUESTED' },
      });
      message =
        decision === 'REJECT'
          ? `${me.name} (${label}) rejected ${r.reqNo}: "${comment}"`
          : `${me.name} (${label}) sent ${r.reqNo} back for changes: "${comment}"`;
    }

    if (message) {
      await notifyUsers(tx, {
        organizationId: r.organizationId,
        userIds: [r.requesterId],
        type:
          decision === 'APPROVE'
            ? 'APPROVAL_STEP_APPROVED'
            : `REQUISITION_${DECIDED_STATUS[decision]}`,
        message,
        link: `/requisitions/${r.id}`,
      });
    }

    const updated = await tx.requisition.findUniqueOrThrow({
      where: { id: r.id },
      include: detailInclude,
    });
    return { decision, requisition: toRequisitionJson(updated, user) };
  });
}
