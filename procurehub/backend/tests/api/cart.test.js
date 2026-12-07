import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { disconnectAll } from '../../src/db/prisma.js';
import { DEMO_USERS, loginCookie } from '../helpers/auth.js';

const app = createApp();
const inr = (rupees) => rupees * 100; // API money is integer paise

let rohan;
let anand;

beforeAll(async () => {
  rohan = await loginCookie(app, DEMO_USERS.rohan);
  anand = await loginCookie(app, DEMO_USERS.anand);
});
beforeEach(async () => {
  await request(app).delete('/api/cart').set('Cookie', rohan);
  await request(app).delete('/api/cart').set('Cookie', anand);
});
afterAll(async () => {
  await request(app).delete('/api/cart').set('Cookie', rohan);
  await request(app).delete('/api/cart').set('Cookie', anand);
  await disconnectAll();
});

const put = (cookie, sku, quantity) =>
  request(app).put(`/api/cart/items/${sku}`).set('Cookie', cookie).send({ quantity });

describe('cart totals', () => {
  it('20 of each Pune item: subtotal 15,06,000, GST 2,71,080, total 17,77,080', async () => {
    for (const sku of ['VL-14', 'CV-24', 'DK-C1', 'EL-T2']) await put(rohan, sku, 20);
    const res = await request(app).get('/api/cart').set('Cookie', rohan);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      subtotal: inr(1506000),
      gst: inr(271080),
      total: inr(1777080),
      listSubtotal: inr(1784000),
      savings: inr(278000),
      hasOffContract: false,
      itemCount: 4,
      unitCount: 80,
      gstRatePercent: 18,
      pricing: 'CONTRACT',
    });
    expect(res.body.lines.map((l) => [l.sku, l.unitPrice, l.appliedMinQty])).toEqual([
      ['VL-14', inr(52700), 10],
      ['CV-24', inr(8900), 10],
      ['DK-C1', inr(7500), 10],
      ['EL-T2', inr(6200), 10],
    ]);
    const chairs = res.body.lines.find((l) => l.sku === 'EL-T2');
    expect(chairs).toMatchObject({ stockStatus: 'LOW_STOCK', availableNow: 12, shortBy: 8 });
  });

  it('changing the quantity moves the line to another tier', async () => {
    await put(rohan, 'VL-14', 20);
    const res = await put(rohan, 'VL-14', 50);
    expect(res.body.lines[0]).toMatchObject({
      quantity: 50,
      unitPrice: inr(50500),
      lineTotal: inr(2525000),
    });
  });

  it('adding to an existing line increases the quantity', async () => {
    await request(app)
      .post('/api/cart/items')
      .set('Cookie', rohan)
      .send({ sku: 'cv-24', quantity: 5 });
    const res = await request(app)
      .post('/api/cart/items')
      .set('Cookie', rohan)
      .send({ sku: 'CV-24', quantity: 5 });
    expect(res.body.lines[0]).toMatchObject({ sku: 'CV-24', quantity: 10, unitPrice: inr(8900) });
  });

  it('ignores any price the client sends', async () => {
    const res = await request(app)
      .put('/api/cart/items/VL-14')
      .set('Cookie', rohan)
      .send({ quantity: 20, unitPrice: 1, lineTotal: 1 });
    expect(res.body.lines[0].unitPrice).toBe(inr(52700));
  });

  it('removes a line and clears the cart', async () => {
    await put(rohan, 'VL-14', 2);
    await put(rohan, 'CV-24', 2);
    const removed = await request(app).delete('/api/cart/items/VL-14').set('Cookie', rohan);
    expect(removed.body.lines.map((l) => l.sku)).toEqual(['CV-24']);
    const cleared = await request(app).delete('/api/cart').set('Cookie', rohan);
    expect(cleared.body).toMatchObject({ lines: [], subtotal: 0, gst: 0, total: 0 });
  });
});

describe('per-company prices in the cart', () => {
  it('Zenith pays its own VL-14 price and list price for off-contract items', async () => {
    await put(anand, 'VL-14', 20);
    const res = await put(anand, 'CV-24', 2);
    const bySku = Object.fromEntries(res.body.lines.map((l) => [l.sku, l]));
    expect(bySku['VL-14']).toMatchObject({ unitPrice: inr(53900), onContract: true });
    expect(bySku['CV-24']).toMatchObject({ unitPrice: inr(10900), onContract: false });
    expect(res.body.hasOffContract).toBe(true);
  });

  it("one buyer's cart is not visible to another company", async () => {
    await put(rohan, 'VL-14', 3);
    const zenith = await request(app).get('/api/cart').set('Cookie', anand);
    expect(zenith.body.lines).toEqual([]);
  });
});

describe('validation and access', () => {
  it('rejects quantity 0, decimals and unknown SKUs', async () => {
    const zero = await put(rohan, 'VL-14', 0);
    expect(zero.status).toBe(400);
    expect(zero.body.error.message).toBe('Quantity must be at least 1.');
    expect((await put(rohan, 'VL-14', 1.5)).status).toBe(400);
    expect((await put(rohan, 'VL-14', 10001)).status).toBe(400);
    expect((await put(rohan, 'XX-999', 1)).status).toBe(404);
  });

  it('a pending company cannot use a cart, but sees list prices in the catalogue', async () => {
    // A valid GSTIN that is not in the simulated registry, so the company stays pending.
    const reg = await request(app)
      .post('/api/organizations/register')
      .send({
        company: {
          legalName: 'Pending Cart Traders Private Limited',
          companyType: 'PRIVATE_LIMITED',
          gstin: '27AAKCP7777Q1Z3',
          pan: 'AAKCP7777Q',
          state: 'Maharashtra',
          address: '5 Station Road, Pune 411001',
          paymentTermsDays: 30,
        },
        admin: {
          name: 'Pat Kumar',
          email: 'owner@pendingcart.example',
          mobile: '9812345678',
          password: 'Strong@123',
        },
      });
    expect(reg.body.organization.status).toBe('PENDING_VERIFICATION');
    const cookie = await loginCookie(app, 'owner@pendingcart.example', 'Strong@123');

    const cart = await request(app).get('/api/cart').set('Cookie', cookie);
    expect(cart.status).toBe(403);
    expect(cart.body.error.code).toBe('ORG_PENDING_VERIFICATION');

    const item = await request(app).get('/api/catalog/items/VL-14').set('Cookie', cookie);
    expect(item.body.pricing).toBe('LIST');
    expect(item.body.item).toMatchObject({ onContract: false, tiers: [], listPrice: inr(62000) });

    const contractOnly = await request(app)
      .get('/api/catalog/items?contractOnly=true')
      .set('Cookie', cookie);
    expect(contractOnly.body.total).toBe(0);
  });

  it('a finance user cannot use a cart', async () => {
    const neeraj = await loginCookie(app, DEMO_USERS.neeraj);
    expect((await request(app).get('/api/cart').set('Cookie', neeraj)).status).toBe(403);
  });
});
