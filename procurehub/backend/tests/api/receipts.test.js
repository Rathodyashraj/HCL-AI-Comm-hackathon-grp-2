import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { disconnectAll, prismaAdmin } from '../../src/db/prisma.js';
import { DEMO_USERS, loginCookie } from '../helpers/auth.js';

const app = createApp();

let rohan;
let meera;
let suresh;
let punIt;

beforeAll(async () => {
  [rohan, meera, suresh] = await Promise.all([
    loginCookie(app, DEMO_USERS.rohan),
    loginCookie(app, DEMO_USERS.meera),
    loginCookie(app, DEMO_USERS.suresh),
  ]);
  punIt = await prismaAdmin.costCenter.findFirstOrThrow({ where: { code: 'CC-PUN-IT' } });
});
afterAll(async () => {
  // Put the Pune budget back for the test files that run after this one.
  await prismaAdmin.costCenter.update({ where: { id: punIt.id }, data: { spent: punIt.spent } });
  await disconnectAll();
});

const receive = (cookie, poId, body) =>
  request(app).post(`/api/purchase-orders/${poId}/receipts`).set('Cookie', cookie).send(body);
const getPo = async (cookie, id) =>
  (await request(app).get(`/api/purchase-orders/${id}`).set('Cookie', cookie)).body.purchaseOrder;

/** Rohan orders 20 chairs (INR 1,24,000: Department head) and Suresh approves -> PO. */
async function orderTwentyChairs() {
  await request(app).delete('/api/cart').set('Cookie', rohan);
  await request(app).put('/api/cart/items/EL-T2').set('Cookie', rohan).send({ quantity: 20 });
  const created = await request(app).post('/api/requisitions').set('Cookie', rohan).send({
    costCenterId: punIt.id,
    deliveryLocation: 'Meridian Pune office, Hinjewadi Phase 1, Pune 411057',
    requiredBy: '2026-12-16',
    justification: 'Chairs for the Pune IT bay.',
  });
  const submitted = await request(app)
    .post(`/api/requisitions/${created.body.requisition.id}/submit`)
    .set('Cookie', rohan);
  const step = submitted.body.requisition.approvalSteps[0];
  const approved = await request(app)
    .post(`/api/approvals/${step.id}/decision`)
    .set('Cookie', suresh)
    .send({ decision: 'APPROVE' });
  expect(approved.body.requisition.status).toBe('ORDERED');
  return approved.body.requisition.purchaseOrders[0].id;
}

describe('scenario 11: GRN for 12 of 20 chairs', () => {
  let poId;
  let chairLine;

  beforeAll(async () => {
    poId = await orderTwentyChairs();
    chairLine = (await getPo(rohan, poId)).lines[0];
  });

  it('receiving more than ordered is refused (400)', async () => {
    const res = await receive(rohan, poId, {
      lines: [{ poLineId: chairLine.id, qtyReceived: 21 }],
    });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe(
      'EL-T2: receiving 21 would make 21 received, but only 20 were ordered (20 still to come).',
    );
    expect(res.body.error.details[0].field).toBe('lines.0.qtyReceived');
  });

  it('records 12: Partly received, 8 backordered, with the 48-hour damage deadline', async () => {
    const res = await receive(rohan, poId, {
      lines: [
        { poLineId: chairLine.id, qtyReceived: 12, qtyDamaged: 0, revisedDate: '2026-12-08' },
      ],
      note: 'Only 12 chairs on the truck.',
    });
    expect(res.status, JSON.stringify(res.body)).toBe(201);

    const grn = res.body.goodsReceipt;
    expect(grn.grnNo).toMatch(/^GRN-26-\d{4}$/);
    expect(grn).toMatchObject({ units: 12, damaged: 0 });
    const hours = (new Date(grn.damageReportBy) - new Date(grn.receivedAt)) / 3600000;
    expect(hours).toBe(48);

    const po = res.body.purchaseOrder;
    expect(po.status).toBe('PARTLY_RECEIVED');
    expect(po.lines[0]).toMatchObject({
      qtyOrdered: 20,
      qtyReceived: 12,
      backorder: 8,
      promisedDate: '2026-12-05',
      revisedDate: '2026-12-08',
    });
    expect(po.goodsReceipts.at(-1)).toMatchObject({ grnNo: grn.grnNo, receivedBy: 'Rohan Mehta' });
    expect(po.timeline.at(-1).label).toBe(
      `Rohan Mehta recorded goods receipt ${grn.grnNo} (12 units)`,
    );
  });

  it('the remaining 8 complete the order', async () => {
    expect(
      (await receive(rohan, poId, { lines: [{ poLineId: chairLine.id, qtyReceived: 9 }] })).status,
    ).toBe(400);
    const res = await receive(rohan, poId, { lines: [{ poLineId: chairLine.id, qtyReceived: 8 }] });
    expect(res.status).toBe(201);
    expect(res.body.purchaseOrder.status).toBe('RECEIVED');
    expect(res.body.purchaseOrder.lines[0].backorder).toBe(0);

    const again = await receive(rohan, poId, {
      lines: [{ poLineId: chairLine.id, qtyReceived: 1 }],
    });
    expect(again.status).toBe(409);
    expect(again.body.error.message).toBe('Everything on this purchase order has been received.');
  });
});

describe('receipts and the three-way match', () => {
  it('receiving the 8 backordered chairs on PO-MI-26-00794 turns INV-26-7758 into Matched', async () => {
    const po = await prismaAdmin.purchaseOrder.findFirstOrThrow({
      where: { poNo: 'PO-MI-26-00794' },
      include: { lines: true },
    });
    const chairs = po.lines.find((l) => l.sku === 'EL-T2');
    const before = await prismaAdmin.invoice.findFirstOrThrow({
      where: { invoiceNo: 'INV-26-7758' },
    });
    expect(before.status).toBe('MATCHED_PARTIAL');

    const res = await receive(meera, po.id, { lines: [{ poLineId: chairs.id, qtyReceived: 8 }] });
    expect(res.status).toBe(201);
    expect(res.body.purchaseOrder.status).toBe('RECEIVED');

    const after = await prismaAdmin.invoice.findFirstOrThrow({
      where: { invoiceNo: 'INV-26-7758' },
    });
    expect(after.status).toBe('MATCHED');
  });
});

describe('validation and access', () => {
  it('damaged cannot exceed received; at least one unit must be received', async () => {
    const po = await prismaAdmin.purchaseOrder.findFirstOrThrow({
      where: { status: 'ISSUED' },
      include: { lines: true },
    });
    const lineId = po.lines[0].id;
    const damaged = await receive(rohan, po.id, {
      lines: [{ poLineId: lineId, qtyReceived: 1, qtyDamaged: 2 }],
    });
    expect(damaged.status).toBe(400);
    expect(damaged.body.error.message).toBe(
      'Damaged units cannot be more than the units received.',
    );

    const nothing = await receive(rohan, po.id, { lines: [{ poLineId: lineId, qtyReceived: 0 }] });
    expect(nothing.status).toBe(400);
    expect(nothing.body.error.message).toBe('Enter a received quantity for at least one line.');

    const stranger = await receive(rohan, po.id, {
      lines: [{ poLineId: '00000000-0000-4000-8000-000000000000', qtyReceived: 1 }],
    });
    expect(stranger.status).toBe(400);
    expect(stranger.body.error.message).toBe('A line does not belong to this purchase order.');
  });

  it('finance cannot record a receipt', async () => {
    const neeraj = await loginCookie(app, DEMO_USERS.neeraj);
    const po = await prismaAdmin.purchaseOrder.findFirstOrThrow({ where: { status: 'ISSUED' } });
    expect((await receive(neeraj, po.id, { lines: [] })).status).toBe(403);
  });
});
