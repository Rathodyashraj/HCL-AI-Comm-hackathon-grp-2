// Approval reminders (node-cron, every 15 minutes).
//   OPEN step waiting 24 h or more -> reminder to the approvers with that title (once)
//   OPEN step past its 48 h due time -> overdue flag, notice to approvers and requester (once)
// Runs across all companies with no signed-in user, so it uses prismaAdmin (allowed for cron).
import cron from 'node-cron';
import { business } from '../config/business.js';
import { prismaAdmin } from '../db/prisma.js';
import { audit } from '../utils/audit.js';
import { notifyUsers, usersWithTitle } from '../modules/notifications/notify.js';
import { TITLE_LABELS } from '../modules/requisitions/approvalRoute.js';

const HOUR_MS = 60 * 60 * 1000;

const openSteps = (where) =>
  prismaAdmin.approvalStep.findMany({
    where: { status: 'OPEN', requisition: { status: 'SUBMITTED' }, ...where },
    include: {
      requisition: { select: { id: true, reqNo: true, requesterId: true, organizationId: true } },
    },
  });

/** One pass of the job. `now` is a parameter so tests can move the clock. */
export async function runApprovalReminders(now = new Date()) {
  const remindBefore = new Date(now.getTime() - business.approvalReminderHours * HOUR_MS);
  let reminded = 0;
  let overdue = 0;

  for (const step of await openSteps({ remindedAt: null, openedAt: { lte: remindBefore } })) {
    await prismaAdmin.$transaction(async (tx) => {
      // Only one run can send the reminder for a step.
      const { count } = await tx.approvalStep.updateMany({
        where: { id: step.id, remindedAt: null },
        data: { remindedAt: now },
      });
      if (count === 0) return;
      const r = step.requisition;
      await notifyUsers(tx, {
        organizationId: r.organizationId,
        userIds: await usersWithTitle(tx, {
          organizationId: r.organizationId,
          title: step.approverTitle,
          excludeUserId: r.requesterId,
        }),
        type: 'APPROVAL_REMINDER',
        message: `Reminder: ${r.reqNo} has been waiting for your approval for over ${business.approvalReminderHours} hours.`,
        link: '/approvals',
      });
      reminded += 1;
    });
  }

  for (const step of await openSteps({ overdue: false, dueAt: { lte: now } })) {
    await prismaAdmin.$transaction(async (tx) => {
      const { count } = await tx.approvalStep.updateMany({
        where: { id: step.id, overdue: false },
        data: { overdue: true },
      });
      if (count === 0) return;
      const r = step.requisition;
      const label = TITLE_LABELS[step.approverTitle];
      const approvers = await usersWithTitle(tx, {
        organizationId: r.organizationId,
        title: step.approverTitle,
        excludeUserId: r.requesterId,
      });
      await notifyUsers(tx, {
        organizationId: r.organizationId,
        userIds: approvers,
        type: 'APPROVAL_OVERDUE',
        message: `${r.reqNo} is overdue: it has waited more than ${business.approvalDueHours} hours for your approval.`,
        link: '/approvals',
      });
      await notifyUsers(tx, {
        organizationId: r.organizationId,
        userIds: [r.requesterId],
        type: 'APPROVAL_OVERDUE',
        message: `${r.reqNo} is overdue with the ${label}. They have been reminded.`,
        link: `/requisitions/${r.id}`,
      });
      await audit(tx, {
        organizationId: r.organizationId,
        action: 'APPROVAL_OVERDUE',
        entity: 'Requisition',
        entityId: r.id,
        details: { stepNo: step.stepNo, round: step.round, title: step.approverTitle },
      });
      overdue += 1;
    });
  }

  return { reminded, overdue };
}

/** Starts the 15-minute schedule. Returns the task so it can be stopped on shutdown. */
export function startApprovalReminderJob(log = console) {
  return cron.schedule('*/15 * * * *', async () => {
    try {
      const { reminded, overdue } = await runApprovalReminders();
      if (reminded || overdue)
        log.log(`[approval reminders] ${reminded} reminded, ${overdue} overdue`);
    } catch (err) {
      log.error('[approval reminders] failed:', err.message);
    }
  });
}
