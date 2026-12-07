import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { disconnectAll, prismaAdmin } from '../../src/db/prisma.js';
import { runApprovalReminders } from '../../src/jobs/approvalReminders.js';
import { DEMO_USERS, loginCookie } from '../helpers/auth.js';

const app = createApp();
const inr = (rupees) => rupees * 100; // API money is integer paise

// Meera (CC-HYD-OPS) is the requester here, with her own delivery location, so these
// orders never look like duplicates in other test files.
const LOCATION = 'Meridian Hyderabad warehouse, Uppal Industrial Area, Hyderabad 500039';
const EACH_20 = { 'VL-14': 20, 'CV-24': 20, 'DK-C1': 20, 'EL-T2': 20 };

let meera;
let suresh;
let kavita;
let rohan;
let hydOps;

beforeAll(async () => {
  [meera, suresh, kavita, rohan] = await Promise.all([
    loginCookie(app, DEMO_USERS.meera),
    loginCookie(app, DEMO_USERS.suresh),
    loginCookie(app, DEMO_USERS.kavita),
    loginCookie(app, DEMO_USERS.rohan),
  ]);
  hydOps = await prismaAdmin.costCenter.findFirstOrThrow({ where: { code: 'CC-HYD-OPS' } });
});
afterAll(async () => {
  // Put the budget back for the test files that run after this one.
  await prismaAdmin.costCenter.update({ where: { id: hydOps.id }, data: { spent: hydOps.spent } });
  await disconnectAll();
});

/** Fills the cart, creates and submits a requisition; returns it. */
async function submitted(cookie, items, costCenterId = hydOps.id) {
  await request(app).delete('/api/cart').set('Cookie', cookie);
  for (const [sku, quantity] of Object.entries(items)) {
    await request(app).put(`/api/cart/items/${sku}`).set('Cookie', cookie).send({ quantity });
  }
  const created = await request(app).post('/api/requisitions').set('Cookie', cookie).send({
    costCenterId,
    deliveryLocation: LOCATION,
    requiredBy: '2026-12-16',
    justification: 'Equipment for the Hyderabad operations floor.',
  });
  expect(created.status, JSON.stringify(created.body)).toBe(201);
  const res = await request(app)
    .post(`/api/requisitions/${created.body.requisition.id}/submit`)
    .set('Cookie', cookie);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body.requisition;
}

const decide = (cookie, stepId, decision, comment) =>
  request(app)
    .post(`/api/approvals/${stepId}/decision`)
    .set('Cookie', cookie)
    .send({ decision, comment });

const stepOf = (req, stepNo) =>
  req.approvalSteps.find((s) => s.round === req.submissionRound && s.stepNo === stepNo);

describe('scenario 8: two approvals in order, then the PO', () => {
  let req;

  beforeAll(async () => {
    req = await submitted(meera, EACH_20);
  });

  it('is in the Department head inbox with the request details', async () => {
    const res = await request(app).get('/api/approvals').set('Cookie', suresh);
    expect(res.status).toBe(200);
    expect(res.body.titleLabel).toBe('Department head');
    const item = res.body.items.find((i) => i.requisition.id === req.id);
    expect(item).toMatchObject({
      stepNo: 1,
      of: 2,
      status: 'OPEN',
      withinBudget: true,
      overdue: false,
      hoursWaiting: 0,
      requisition: {
        reqNo: req.reqNo,
        requester: 'Meera Pillai',
        costCenter: 'CC-HYD-OPS',
        subtotal: inr(1506000),
      },
    });
  });

  it('the Finance controller cannot act before step 1 is approved', async () => {
    const res = await decide(kavita, stepOf(req, 2).id, 'APPROVE');
    expect(res.status).toBe(409);
    expect(res.body.error.message).toBe(
      'This step is not open yet: an earlier approver has not decided.',
    );
    const wrongTitle = await decide(kavita, stepOf(req, 1).id, 'APPROVE');
    expect(wrongTitle.status).toBe(403);
    expect(wrongTitle.body.error.message).toBe('This approval is for the Department head.');
  });

  it('shows the approver the check cards', async () => {
    const res = await request(app)
      .get(`/api/approvals/${stepOf(req, 1).id}`)
      .set('Cookie', suresh);
    expect(res.status).toBe(200);
    expect(res.body.canDecide).toBe(true);
    expect(res.body.checks.budget).toMatchObject({
      ok: true,
      remaining: inr(1760000),
      after: inr(254000),
    });
    expect(res.body.checks.contract.ok).toBe(true);
    expect(res.body.checks.delivery).toMatchObject({ ok: true });
    expect(res.body.checks.delivery.message).toMatch(/8 × EL-T2 on 5 Dec 2026/);
    expect(res.body.checks.duplicates.ok).toBe(true);
  });

  it('suresh approves step 1: still SUBMITTED, step 2 opens, kavita and meera are told', async () => {
    const res = await decide(suresh, stepOf(req, 1).id, 'APPROVE', 'Fine for the ops floor.');
    expect(res.status).toBe(200);
    const after = res.body.requisition;
    expect(after.status).toBe('SUBMITTED');
    expect(stepOf(after, 1)).toMatchObject({
      status: 'APPROVED',
      approver: { name: 'Suresh Menon' },
    });
    expect(stepOf(after, 2)).toMatchObject({ status: 'OPEN' });
    expect(after.currentStep).toMatchObject({ stepNo: 2, label: 'Finance controller' });

    const kavitaNote = await prismaAdmin.notification.findFirst({
      where: { user: { email: DEMO_USERS.kavita }, type: 'APPROVAL_REQUESTED' },
      orderBy: { createdAt: 'desc' },
    });
    expect(kavitaNote.message).toContain(req.reqNo);
    const meeraNote = await prismaAdmin.notification.findFirst({
      where: { user: { email: DEMO_USERS.meera }, type: 'APPROVAL_STEP_APPROVED' },
      orderBy: { createdAt: 'desc' },
    });
    expect(meeraNote.message).toBe(
      `Suresh Menon (Department head) approved ${req.reqNo}. It is now with the Finance controller.`,
    );

    // A step cannot be decided twice.
    expect((await decide(suresh, stepOf(req, 1).id, 'APPROVE')).status).toBe(409);
  });

  it('kavita approves step 2: PO issued, requisition ORDERED, budget committed', async () => {
    const res = await decide(kavita, stepOf(req, 2).id, 'APPROVE');
    expect(res.status).toBe(200);
    const after = res.body.requisition;
    expect(after.status).toBe('ORDERED');
    expect(after.purchaseOrders).toHaveLength(1);
    const [po] = after.purchaseOrders;
    expect(po.poNo).toMatch(/^PO-MI-26-\d{5}$/);

    const cc = await prismaAdmin.costCenter.findUniqueOrThrow({ where: { id: hydOps.id } });
    expect(cc.spent - hydOps.spent).toBe(150600000n);

    const detail = await request(app).get(`/api/purchase-orders/${po.id}`).set('Cookie', meera);
    expect(detail.status).toBe(200);
    expect(detail.body.purchaseOrder).toMatchObject({
      status: 'ISSUED',
      subtotal: inr(1506000),
      gst: inr(271080),
      total: inr(1777080),
      paymentTermsDays: 30,
      supplier: { name: 'Northstar Office Solutions Pvt Ltd' },
      requisition: { reqNo: req.reqNo },
    });
    const lines = detail.body.purchaseOrder.lines;
    expect(lines.map((l) => [l.sku, l.qtyOrdered, l.qtyReceived, l.backorder])).toEqual([
      ['VL-14', 20, 0, 20],
      ['CV-24', 20, 0, 20],
      ['DK-C1', 20, 0, 20],
      ['EL-T2', 20, 0, 20],
    ]);
    // Promised date = today (25 Nov) + lead time.
    expect(lines.find((l) => l.sku === 'EL-T2').promisedDate).toBe('2026-12-05');
    expect(lines.find((l) => l.sku === 'VL-14').promisedDate).toBe('2026-11-28');

    expect(detail.body.purchaseOrder.timeline.map((e) => e.label)).toEqual([
      'Meera Pillai created the requisition',
      `Meera Pillai submitted ${req.reqNo} for approval`,
      'Suresh Menon (Department head) approved step 1',
      'Kavita Rao (Finance controller) approved step 2',
      `Purchase order ${po.poNo} issued`,
    ]);

    const note = await prismaAdmin.notification.findFirst({
      where: { user: { email: DEMO_USERS.meera }, type: 'PO_ISSUED' },
      orderBy: { createdAt: 'desc' },
    });
    expect(note.message).toBe(
      `${req.reqNo} is approved. ${po.poNo} issued (INR 17,77,080 incl. GST).`,
    );
  });

  it('kavita can see what she decided', async () => {
    const res = await request(app).get('/api/approvals?status=DECIDED').set('Cookie', kavita);
    expect(
      res.body.items.some((i) => i.requisition.id === req.id && i.decision.status === 'APPROVED'),
    ).toBe(true);
  });
});

describe('scenario 9: reject needs a comment', () => {
  it('reject without a comment is refused (400); with one, the requisition is rejected', async () => {
    const req = await submitted(meera, { 'CV-24': 6 }); // 6 x 9,400 = 56,400: Department head only
    const step = stepOf(req, 1);

    const bare = await decide(suresh, step.id, 'REJECT');
    expect(bare.status).toBe(400);
    expect(bare.body.error.message).toBe(
      'Add a comment to say why you are rejecting this requisition.',
    );
    expect(bare.body.error.details[0].field).toBe('comment');
    const blank = await decide(suresh, step.id, 'REJECT', '   ');
    expect(blank.status).toBe(400);

    const res = await decide(suresh, step.id, 'REJECT', 'We already have spare monitors.');
    expect(res.status).toBe(200);
    expect(res.body.requisition).toMatchObject({ status: 'REJECTED' });
    expect(stepOf(res.body.requisition, 1)).toMatchObject({
      status: 'REJECTED',
      comment: 'We already have spare monitors.',
    });
    const note = await prismaAdmin.notification.findFirst({
      where: { user: { email: DEMO_USERS.meera }, type: 'REQUISITION_REJECTED' },
      orderBy: { createdAt: 'desc' },
    });
    expect(note.message).toBe(
      `Suresh Menon (Department head) rejected ${req.reqNo}: "We already have spare monitors."`,
    );
  });
});

describe('send back, edit and resubmit', () => {
  it('starts a new approval round and keeps the old decision', async () => {
    const req = await submitted(meera, { 'CV-24': 6 });
    expect((await decide(suresh, stepOf(req, 1).id, 'SEND_BACK')).status).toBe(400);
    const sent = await decide(
      suresh,
      stepOf(req, 1).id,
      'SEND_BACK',
      'Make it 7 monitors, please.',
    );
    expect(sent.body.requisition.status).toBe('CHANGES_REQUESTED');

    const edited = await request(app)
      .patch(`/api/requisitions/${req.id}`)
      .set('Cookie', meera)
      .send({ lines: [{ sku: 'CV-24', quantity: 7 }] });
    expect(edited.status).toBe(200);
    const again = await request(app)
      .post(`/api/requisitions/${req.id}/submit`)
      .set('Cookie', meera);
    expect(again.status).toBe(200);
    const r = again.body.requisition;
    expect(r).toMatchObject({ status: 'SUBMITTED', reqNo: req.reqNo, submissionRound: 2 });
    expect(r.approvalSteps.map((s) => [s.round, s.stepNo, s.status])).toEqual([
      [1, 1, 'SENT_BACK'],
      [2, 1, 'OPEN'],
    ]);
  });
});

describe('self-approval and access', () => {
  it('an approver cannot approve their own requisition', async () => {
    // Give Suresh buyer rights for this test only.
    const original = await prismaAdmin.user.findUniqueOrThrow({
      where: { email: DEMO_USERS.suresh },
    });
    await prismaAdmin.user.update({
      where: { id: original.id },
      data: { roles: ['APPROVER', 'BUYER'], costCenterId: hydOps.id },
    });
    try {
      const sureshBuyer = await loginCookie(app, DEMO_USERS.suresh);
      const req = await submitted(sureshBuyer, { 'CV-24': 6 });

      const inbox = await request(app).get('/api/approvals').set('Cookie', sureshBuyer);
      const item = inbox.body.items.find((i) => i.requisition.id === req.id);
      expect(item.ownRequisition).toBe(true);

      const res = await decide(sureshBuyer, stepOf(req, 1).id, 'APPROVE');
      expect(res.status).toBe(403);
      expect(res.body.error).toEqual({
        code: 'SELF_APPROVAL',
        message: 'You cannot approve your own requisition.',
      });
      await prismaAdmin.requisition.delete({ where: { id: req.id } });
    } finally {
      await prismaAdmin.user.update({
        where: { id: original.id },
        data: { roles: original.roles, costCenterId: original.costCenterId },
      });
    }
  });

  it('a buyer cannot open the approvals inbox', async () => {
    const res = await request(app).get('/api/approvals').set('Cookie', rohan);
    expect(res.status).toBe(403);
  });

  it('an unknown step is 404', async () => {
    const res = await decide(suresh, '00000000-0000-4000-8000-000000000000', 'APPROVE');
    expect(res.status).toBe(404);
  });
});

describe('budget at the last approval', () => {
  it('is checked again: if it no longer fits, nothing is approved', async () => {
    const req = await submitted(meera, { 'CV-24': 6 }); // 56,400
    const cc = await prismaAdmin.costCenter.findUniqueOrThrow({ where: { id: hydOps.id } });
    // Something else used the budget since the requisition was submitted.
    await prismaAdmin.costCenter.update({
      where: { id: hydOps.id },
      data: { spent: cc.annualBudget - 1000000n },
    });
    try {
      const res = await decide(suresh, stepOf(req, 1).id, 'APPROVE');
      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('BUDGET_EXCEEDED');
      expect(res.body.error.message).toBe(
        'This order (INR 56,400) exceeds the remaining budget of INR 10,000 for CC-HYD-OPS. Reject it or send it back.',
      );
      const still = await request(app)
        .get(`/api/approvals/${stepOf(req, 1).id}`)
        .set('Cookie', suresh);
      expect(still.body.step.status).toBe('OPEN');
      expect(still.body.checks.budget.ok).toBe(false);
    } finally {
      await prismaAdmin.costCenter.update({ where: { id: hydOps.id }, data: { spent: cc.spent } });
    }
    await decide(suresh, stepOf(req, 1).id, 'REJECT', 'Clearing up after the budget test.');
  });
});

describe('approval reminders (cron job)', () => {
  it('reminds at 24 hours and flags overdue at 48 hours, once each', async () => {
    const req = await submitted(meera, { 'CV-24': 6 });
    const step = stepOf(req, 1);
    const now = new Date();
    const hoursAgo = (h) => new Date(now.getTime() - h * 60 * 60 * 1000);

    // 25 hours waiting: reminder, not overdue yet.
    await prismaAdmin.approvalStep.update({
      where: { id: step.id },
      data: { openedAt: hoursAgo(25), dueAt: new Date(hoursAgo(25).getTime() + 48 * 3600000) },
    });
    await runApprovalReminders(now);
    let row = await prismaAdmin.approvalStep.findUniqueOrThrow({ where: { id: step.id } });
    expect(row.remindedAt).not.toBeNull();
    expect(row.overdue).toBe(false);
    const reminder = await prismaAdmin.notification.findFirst({
      where: { user: { email: DEMO_USERS.suresh }, type: 'APPROVAL_REMINDER' },
      orderBy: { createdAt: 'desc' },
    });
    expect(reminder.message).toBe(
      `Reminder: ${req.reqNo} has been waiting for your approval for over 24 hours.`,
    );

    // 49 hours waiting: overdue.
    await prismaAdmin.approvalStep.update({
      where: { id: step.id },
      data: { openedAt: hoursAgo(49), dueAt: hoursAgo(1) },
    });
    await runApprovalReminders(now);
    row = await prismaAdmin.approvalStep.findUniqueOrThrow({ where: { id: step.id } });
    expect(row.overdue).toBe(true);

    // Running again sends nothing new.
    const count = () =>
      prismaAdmin.notification.count({
        where: {
          message: { contains: req.reqNo },
          type: { in: ['APPROVAL_REMINDER', 'APPROVAL_OVERDUE'] },
        },
      });
    const before = await count();
    await runApprovalReminders(now);
    expect(await count()).toBe(before);

    const inbox = await request(app).get('/api/approvals').set('Cookie', suresh);
    expect(inbox.body.items.find((i) => i.id === step.id)).toMatchObject({
      overdue: true,
      hoursWaiting: 49,
    });

    await decide(suresh, step.id, 'REJECT', 'Clearing up after the reminder test.');
  });
});

describe('notifications API', () => {
  it('lists my notifications and marks them read', async () => {
    const list = await request(app).get('/api/notifications?size=5').set('Cookie', meera);
    expect(list.status).toBe(200);
    expect(list.body.unreadCount).toBeGreaterThan(0);
    const first = list.body.items[0];
    expect(first).toMatchObject({ read: false });

    await request(app).post(`/api/notifications/${first.id}/read`).set('Cookie', meera).expect(204);
    const after = await request(app).get('/api/notifications').set('Cookie', meera);
    expect(after.body.unreadCount).toBe(list.body.unreadCount - 1);

    // Someone else cannot mark Meera's notifications.
    await request(app).post('/api/notifications/read-all').set('Cookie', rohan).expect(204);
    const still = await request(app).get('/api/notifications').set('Cookie', meera);
    expect(still.body.unreadCount).toBe(after.body.unreadCount);

    await request(app).post('/api/notifications/read-all').set('Cookie', meera).expect(204);
    const none = await request(app).get('/api/notifications').set('Cookie', meera);
    expect(none.body.unreadCount).toBe(0);
  });
});

describe('purchase order list', () => {
  it('lists the company POs for buyers and finance, newest first', async () => {
    const neeraj = await loginCookie(app, DEMO_USERS.neeraj);
    const res = await request(app).get('/api/purchase-orders').set('Cookie', neeraj);
    expect(res.status).toBe(200);
    const seeded = res.body.items.find((p) => p.poNo === 'PO-MI-26-00794');
    expect(seeded).toMatchObject({
      status: 'PARTLY_RECEIVED',
      unitsOrdered: 80,
      unitsReceived: 72,
    });

    expect((await request(app).get('/api/purchase-orders').set('Cookie', suresh)).status).toBe(403);
    const anand = await loginCookie(app, DEMO_USERS.anand);
    const zenith = await request(app).get('/api/purchase-orders').set('Cookie', anand);
    expect(zenith.body.items.some((p) => p.poNo === 'PO-MI-26-00794')).toBe(false);
  });

  it('shows the seeded PO-MI-26-00794 with its receipts and timeline', async () => {
    const po = await prismaAdmin.purchaseOrder.findFirstOrThrow({
      where: { poNo: 'PO-MI-26-00794' },
    });
    const res = await request(app).get(`/api/purchase-orders/${po.id}`).set('Cookie', meera);
    const body = res.body.purchaseOrder;
    expect(body.lines.find((l) => l.sku === 'EL-T2')).toMatchObject({
      qtyOrdered: 20,
      qtyReceived: 12,
      backorder: 8,
      promisedDate: '2026-11-28',
      revisedDate: '2026-12-05',
    });
    expect(body.goodsReceipts.map((g) => g.grnNo)).toEqual(['GRN-26-0211', 'GRN-26-0219']);
    expect(body.invoices.map((i) => i.invoiceNo)).toEqual([
      'INV-26-7731',
      'INV-26-7742',
      'INV-26-7758',
    ]);
    expect(body.timeline.at(-1).label).toBe(
      'Meera Pillai recorded goods receipt GRN-26-0219 (12 units)',
    );
  });
});
