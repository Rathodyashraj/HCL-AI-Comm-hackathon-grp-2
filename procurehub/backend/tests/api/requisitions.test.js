import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { disconnectAll, prismaAdmin } from '../../src/db/prisma.js';
import { DEMO_USERS, loginCookie } from '../helpers/auth.js';

const app = createApp();
const inr = (rupees) => rupees * 100; // API money is integer paise

const PUNE = 'Meridian Pune office, Hinjewadi Phase 1, Pune 411057';
const HYDERABAD = 'Meridian Hyderabad office, Plot 14, IDA Uppal, Hyderabad 500039';
const PUNE_ORDER = ['VL-14', 'CV-24', 'DK-C1', 'EL-T2'];

let rohan;
let meera;
let anand;
let punIt; // CC-PUN-IT id

beforeAll(async () => {
  [rohan, meera, anand] = await Promise.all([
    loginCookie(app, DEMO_USERS.rohan),
    loginCookie(app, DEMO_USERS.meera),
    loginCookie(app, DEMO_USERS.anand),
  ]);
  punIt = (await prismaAdmin.costCenter.findFirstOrThrow({ where: { code: 'CC-PUN-IT' } })).id;
});
beforeEach(async () => {
  for (const c of [rohan, meera, anand]) await request(app).delete('/api/cart').set('Cookie', c);
});
afterAll(disconnectAll);

async function fillCart(cookie, items) {
  for (const [sku, quantity] of Object.entries(items)) {
    const res = await request(app)
      .put(`/api/cart/items/${sku}`)
      .set('Cookie', cookie)
      .send({ quantity });
    expect(res.status).toBe(200);
  }
}

const header = (overrides = {}) => ({
  costCenterId: punIt,
  deliveryLocation: PUNE,
  requiredBy: '2026-12-16',
  justification: 'Workstations for the new Pune IT team.',
  ...overrides,
});

async function createDraft(cookie, items, overrides) {
  await fillCart(cookie, items);
  const res = await request(app)
    .post('/api/requisitions')
    .set('Cookie', cookie)
    .send(header(overrides));
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.requisition;
}

const each20 = Object.fromEntries(PUNE_ORDER.map((sku) => [sku, 20]));

describe('scenario 6: REQ for the Pune team (INR 15,06,000)', () => {
  it('preview shows budget 18,50,000 -> 3,44,000, route Dept head then Finance controller, chair split', async () => {
    await fillCart(rohan, each20);
    const res = await request(app)
      .post('/api/requisitions/preview')
      .set('Cookie', rohan)
      .send({ costCenterId: punIt, deliveryLocation: PUNE, requiredBy: '2026-12-16' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      subtotal: inr(1506000),
      gst: inr(271080),
      total: inr(1777080),
      canSubmit: true,
      blockers: [],
      duplicates: [],
      budget: {
        costCenter: { code: 'CC-PUN-IT' },
        remaining: inr(1850000),
        after: inr(344000),
        withinBudget: true,
      },
      route: {
        version: '2026.2',
        autoApprove: false,
        steps: [
          { stepNo: 1, title: 'DEPT_HEAD', label: 'Department head' },
          { stepNo: 2, title: 'FINANCE_CONTROLLER', label: 'Finance controller' },
        ],
      },
    });
    const chairs = res.body.lines.find((l) => l.sku === 'EL-T2');
    expect(chairs).toMatchObject({ shipNowQty: 12, shipLaterQty: 8, laterDate: '2026-12-05' });
    expect(res.body.warnings[0].message).toBe(
      'Only 12 of ErgoLite Task Chair in stock: 12 ship now, 8 on 5 Dec 2026.',
    );
  });

  it('creates a draft (no number yet), empties the cart, then submits as the next REQ number', async () => {
    const draft = await createDraft(rohan, each20);
    expect(draft).toMatchObject({
      status: 'DRAFT',
      reqNo: null,
      subtotal: inr(1506000),
      canSubmit: true,
    });
    expect(draft.lines).toHaveLength(4);

    const cart = await request(app).get('/api/cart').set('Cookie', rohan);
    expect(cart.body.lines).toEqual([]);

    const counter = await prismaAdmin.counter.findFirstOrThrow({
      where: { key: 'REQ', year: 2026, organization: { orgCode: 'MI-00418' } },
    });
    const res = await request(app)
      .post(`/api/requisitions/${draft.id}/submit`)
      .set('Cookie', rohan);
    expect(res.status, JSON.stringify(res.body)).toBe(200);

    const req = res.body.requisition;
    // The seed starts the counter at 457, so on a fresh database this is REQ-2026-0457.
    expect(req.reqNo).toBe(`REQ-2026-${String(counter.nextValue).padStart(4, '0')}`);
    expect(req).toMatchObject({
      status: 'SUBMITTED',
      approvalRuleVersion: '2026.2',
      submissionRound: 1,
    });
    expect(req.approvalSteps.map((s) => [s.stepNo, s.title, s.status])).toEqual([
      [1, 'DEPT_HEAD', 'OPEN'],
      [2, 'FINANCE_CONTROLLER', 'WAITING'],
    ]);
    expect(req.currentStep).toMatchObject({ stepNo: 1, of: 2, label: 'Department head' });

    const note = await prismaAdmin.notification.findFirst({
      where: { user: { email: DEMO_USERS.suresh }, type: 'APPROVAL_REQUESTED' },
      orderBy: { createdAt: 'desc' },
    });
    expect(note.message).toBe(
      `${req.reqNo} from Rohan Mehta (INR 15,06,000 excl. GST) needs your approval.`,
    );

    // A submitted requisition cannot be edited, deleted or submitted again.
    expect(
      (await request(app).post(`/api/requisitions/${draft.id}/submit`).set('Cookie', rohan)).status,
    ).toBe(409);
    expect(
      (
        await request(app)
          .patch(`/api/requisitions/${draft.id}`)
          .set('Cookie', rohan)
          .send({ justification: 'Changed my mind again.' })
      ).status,
    ).toBe(409);
    expect(
      (await request(app).delete(`/api/requisitions/${draft.id}`).set('Cookie', rohan)).status,
    ).toBe(409);
  });
});

describe('scenario 7: 40 laptops (INR 21,08,000) against 18,50,000', () => {
  it('preview blocks it and submit refuses with BUDGET_EXCEEDED, using no number', async () => {
    const draft = await createDraft(rohan, { 'VL-14': 40 });
    const message =
      'This order (INR 21,08,000) exceeds the remaining budget of INR 18,50,000 for CC-PUN-IT.';

    const preview = await request(app)
      .get(`/api/requisitions/${draft.id}/preview`)
      .set('Cookie', rohan);
    expect(preview.body).toMatchObject({
      subtotal: inr(2108000),
      canSubmit: false,
      budget: { remaining: inr(1850000), after: -inr(258000), withinBudget: false },
      blockers: [{ code: 'BUDGET_EXCEEDED', message }],
    });

    const before = await prismaAdmin.counter.findFirstOrThrow({
      where: { key: 'REQ', year: 2026, organization: { orgCode: 'MI-00418' } },
    });
    const res = await request(app)
      .post(`/api/requisitions/${draft.id}/submit`)
      .set('Cookie', rohan);
    expect(res.status).toBe(422);
    expect(res.body.error).toEqual({ code: 'BUDGET_EXCEEDED', message });

    const after = await prismaAdmin.counter.findFirstOrThrow({ where: { id: before.id } });
    expect(after.nextValue).toBe(before.nextValue);
    const still = await request(app).get(`/api/requisitions/${draft.id}`).set('Cookie', rohan);
    expect(still.body.requisition).toMatchObject({ status: 'DRAFT', reqNo: null });

    // Reducing the quantity makes it submittable.
    const edited = await request(app)
      .patch(`/api/requisitions/${draft.id}`)
      .set('Cookie', rohan)
      .send({ lines: [{ sku: 'VL-14', quantity: 30 }] });
    expect(edited.body.requisition.subtotal).toBe(inr(30 * 52700));
    const ok = await request(app).get(`/api/requisitions/${draft.id}/preview`).set('Cookie', rohan);
    expect(ok.body.canSubmit).toBe(true);

    expect(
      (await request(app).delete(`/api/requisitions/${draft.id}`).set('Cookie', rohan)).status,
    ).toBe(204);
  });
});

describe('scenario 10: 4 chairs, INR 26,400 on contract', () => {
  it('is auto-approved, the PO is issued and the budget is committed', async () => {
    const before = await prismaAdmin.costCenter.findUniqueOrThrow({ where: { id: punIt } });
    const draft = await createDraft(rohan, { 'EL-T2': 4 });
    expect(draft.subtotal).toBe(inr(26400));
    const res = await request(app)
      .post(`/api/requisitions/${draft.id}/submit`)
      .set('Cookie', rohan);
    expect(res.status).toBe(200);
    expect(res.body.requisition).toMatchObject({
      status: 'ORDERED',
      autoApproved: true,
      approvalSteps: [],
    });
    const [po] = res.body.requisition.purchaseOrders;
    expect(po).toMatchObject({ status: 'ISSUED' });
    expect(po.poNo).toMatch(/^PO-MI-26-\d{5}$/);

    const after = await prismaAdmin.costCenter.findUniqueOrThrow({ where: { id: punIt } });
    expect(after.spent - before.spent).toBe(2640000n);

    // Put the budget back so the other tests see the seeded 18,50,000.
    await prismaAdmin.costCenter.update({ where: { id: punIt }, data: { spent: before.spent } });
  });
});

describe('warnings and routing', () => {
  it('warns about a duplicate of PO-MI-26-00794 (same items and Hyderabad location)', async () => {
    await fillCart(rohan, each20);
    const res = await request(app)
      .post('/api/requisitions/preview')
      .set('Cookie', rohan)
      .send({ costCenterId: punIt, deliveryLocation: HYDERABAD });
    expect(res.body.duplicates.map((d) => d.poNo)).toEqual(['PO-MI-26-00794']);
    expect(res.body.warnings.some((w) => w.type === 'DUPLICATE_ORDER')).toBe(true);
  });

  it('warns when the chairs arrive after the required-by date', async () => {
    await fillCart(rohan, { 'EL-T2': 20 });
    const res = await request(app)
      .post('/api/requisitions/preview')
      .set('Cookie', rohan)
      .send({ costCenterId: punIt, requiredBy: '2026-12-01' });
    expect(res.body.lines[0].lateForRequiredBy).toBe(true);
    expect(res.body.warnings[0].message).toMatch(/after your required-by date of 1 Dec 2026/);
  });

  it('a Zenith off-contract order goes to the Procurement manager', async () => {
    const zenithCc = await prismaAdmin.costCenter.findFirstOrThrow({
      where: { code: 'CC-SUR-IT' },
    });
    await fillCart(anand, { 'CV-24': 2 });
    const res = await request(app)
      .post('/api/requisitions/preview')
      .set('Cookie', anand)
      .send({ costCenterId: zenithCc.id });
    expect(res.body).toMatchObject({
      subtotal: inr(21800),
      hasOffContract: true,
      route: { autoApprove: false, steps: [{ title: 'PROCUREMENT_MANAGER' }] },
    });
  });
});

describe('validation and access', () => {
  it('rejects a past required-by date and an empty cart', async () => {
    await fillCart(rohan, { 'CV-24': 1 });
    const past = await request(app)
      .post('/api/requisitions')
      .set('Cookie', rohan)
      .send(header({ requiredBy: '2026-11-01' }));
    expect(past.status).toBe(400);
    expect(past.body.error.message).toBe('The required-by date cannot be in the past.');

    await request(app).delete('/api/cart').set('Cookie', rohan);
    const empty = await request(app).post('/api/requisitions').set('Cookie', rohan).send(header());
    expect(empty.status).toBe(400);
    expect(empty.body.error.code).toBe('CART_EMPTY');
  });

  it('rejects missing fields with clear messages', async () => {
    const res = await request(app).post('/api/requisitions').set('Cookie', rohan).send({
      costCenterId: punIt,
      deliveryLocation: '',
      requiredBy: '2026-02-30',
      justification: 'x',
    });
    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d) => d.field).sort()).toEqual([
      'deliveryLocation',
      'justification',
      'requiredBy',
    ]);
  });

  it("cannot use another company's cost center", async () => {
    await fillCart(anand, { 'VL-14': 1 });
    const res = await request(app)
      .post('/api/requisitions/preview')
      .set('Cookie', anand)
      .send({ costCenterId: punIt });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe('Choose one of your company cost centers.');
  });

  it("another buyer cannot see or change someone else's requisition", async () => {
    const draft = await createDraft(rohan, { 'CV-24': 1 });
    expect(
      (await request(app).get(`/api/requisitions/${draft.id}`).set('Cookie', meera)).status,
    ).toBe(404);
    expect(
      (await request(app).post(`/api/requisitions/${draft.id}/submit`).set('Cookie', meera)).status,
    ).toBe(404);
    expect(
      (await request(app).get(`/api/requisitions/${draft.id}`).set('Cookie', anand)).status,
    ).toBe(404);

    // An approver in the same company can read it.
    const suresh = await loginCookie(app, DEMO_USERS.suresh);
    expect(
      (await request(app).get(`/api/requisitions/${draft.id}`).set('Cookie', suresh)).status,
    ).toBe(200);
    await request(app).delete(`/api/requisitions/${draft.id}`).set('Cookie', rohan);
  });

  it('lists my requisitions, filtered by status', async () => {
    const res = await request(app).get('/api/requisitions?status=SUBMITTED').set('Cookie', rohan);
    expect(res.status).toBe(200);
    expect(res.body.items.length).toBeGreaterThan(0);
    for (const item of res.body.items) expect(item.status).toBe('SUBMITTED');
    expect(res.body.items[0]).toMatchObject({
      costCenter: 'CC-PUN-IT',
      waitingFor: 'Department head',
    });

    // Meera does not see Rohan's requisitions.
    const theirs = await request(app).get('/api/requisitions').set('Cookie', meera);
    expect(theirs.body.items.every((i) => i.reqNo !== res.body.items[0].reqNo)).toBe(true);
  });

  it('form options give the buyer cost center, today and known locations', async () => {
    const res = await request(app).get('/api/requisitions/form-options').set('Cookie', rohan);
    expect(res.body).toMatchObject({ today: '2026-11-25', defaultCostCenterId: punIt });
    expect(res.body.costCenters.find((c) => c.code === 'CC-PUN-IT').remaining).toBe(inr(1850000));
    expect(res.body.locations).toContain(HYDERABAD);
  });
});
