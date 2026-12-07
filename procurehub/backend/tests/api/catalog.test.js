import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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
afterAll(disconnectAll);

const get = (cookie, url) => request(app).get(url).set('Cookie', cookie);

describe('GET /api/catalog/items/:sku: per-company prices', () => {
  it('Meridian sees its own VL-14 tiers', async () => {
    const res = await get(rohan, '/api/catalog/items/VL-14');
    expect(res.status).toBe(200);
    expect(res.body.pricing).toBe('CONTRACT');
    expect(res.body.item).toMatchObject({
      sku: 'VL-14',
      name: 'Vertex Business Laptop 14',
      listPrice: inr(62000),
      stock: 120,
      stockStatus: 'IN_STOCK',
      leadTimeDays: 3,
      onContract: true,
    });
    expect(res.body.item.tiers).toEqual([
      { minQty: 1, maxQty: 9, unitPrice: inr(54900) },
      { minQty: 10, maxQty: 49, unitPrice: inr(52700) },
      { minQty: 50, maxQty: null, unitPrice: inr(50500) },
    ]);
    expect(res.body.item.specifications.ram).toBe('16 GB');
  });

  it("Zenith sees its own VL-14 tiers and none of Meridian's", async () => {
    const res = await get(anand, '/api/catalog/items/VL-14');
    expect(res.body.item.tiers.map((t) => t.unitPrice)).toEqual([
      inr(55900),
      inr(53900),
      inr(51900),
    ]);
  });

  it('an item not on Zenith contract shows list price only', async () => {
    const res = await get(anand, '/api/catalog/items/CV-24');
    expect(res.body.item).toMatchObject({ onContract: false, tiers: [], listPrice: inr(10900) });
  });

  it('accepts a lower-case SKU and returns 404 for an unknown one', async () => {
    expect((await get(rohan, '/api/catalog/items/vl-14')).status).toBe(200);
    const missing = await get(rohan, '/api/catalog/items/XX-999');
    expect(missing.status).toBe(404);
    expect(missing.body.error.message).toBe('Item XX-999 is not in the catalogue.');
  });
});

describe('GET /api/catalog/items/:sku/price', () => {
  it('20 laptops for Meridian: INR 52,700 each, 10-49 tier', async () => {
    const res = await get(rohan, '/api/catalog/items/VL-14/price?qty=20');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      quantity: 20,
      unitPrice: inr(52700),
      lineTotal: inr(1054000),
      appliedMinQty: 10,
      onContract: true,
    });
  });

  it('50 laptops for Meridian: INR 50,500 each', async () => {
    const res = await get(rohan, '/api/catalog/items/VL-14/price?qty=50');
    expect(res.body.unitPrice).toBe(inr(50500));
  });

  it('20 chairs: 12 available now, 8 short', async () => {
    const res = await get(rohan, '/api/catalog/items/EL-T2/price?qty=20');
    expect(res.body).toMatchObject({ unitPrice: inr(6200), availableNow: 12, shortBy: 8 });
  });

  it('rejects a bad quantity with a clear message', async () => {
    const zero = await get(rohan, '/api/catalog/items/VL-14/price?qty=0');
    expect(zero.status).toBe(400);
    expect(zero.body.error.message).toBe('Quantity must be at least 1.');
    const text = await get(rohan, '/api/catalog/items/VL-14/price?qty=abc');
    expect(text.status).toBe(400);
  });
});

describe('GET /api/catalog/items: search', () => {
  it('lists 132 items for Meridian, paginated', async () => {
    const res = await get(rohan, '/api/catalog/items?size=50');
    expect(res.body).toMatchObject({ total: 132, page: 1, size: 50, totalPages: 3 });
    expect(res.body.items).toHaveLength(50);
  });

  it('searches by words in the name', async () => {
    const res = await get(rohan, '/api/catalog/items?query=task%20chair');
    expect(res.body.items.map((i) => i.sku)).toEqual(['EL-T2']);
  });

  it('filters by category', async () => {
    const res = await get(rohan, '/api/catalog/items?category=Monitors');
    expect(res.body.items.map((i) => i.sku)).toEqual(['CV-24']);
  });

  it('contract only: Zenith has just VL-14 on contract', async () => {
    const res = await get(anand, '/api/catalog/items?contractOnly=true');
    expect(res.body.total).toBe(1);
    expect(res.body.items[0].sku).toBe('VL-14');
  });

  it('ships within 2 days: only in-stock items with a lead time of 2 days or less', async () => {
    const res = await get(rohan, '/api/catalog/items?shipsWithinDays=2&size=100');
    expect(res.body.items.length).toBeGreaterThan(0);
    for (const item of res.body.items) {
      expect(item.leadTimeDays).toBeLessThanOrEqual(2);
      expect(item.stock).toBeGreaterThan(0);
    }
    expect(res.body.items.map((i) => i.sku)).toContain('PP-A4');
  });

  it('lists categories', async () => {
    const res = await get(rohan, '/api/catalog/categories');
    expect(res.body.categories).toHaveLength(20);
    expect(res.body.categories).toContainEqual({ name: 'Laptops', itemCount: 1 });
  });

  it('rejects contractOnly values other than true/false', async () => {
    const res = await get(rohan, '/api/catalog/items?contractOnly=yes');
    expect(res.status).toBe(400);
  });
});

describe('access', () => {
  it('requires sign-in', async () => {
    expect((await request(app).get('/api/catalog/items')).status).toBe(401);
  });

  it('is for buyers: an approver gets 403', async () => {
    const suresh = await loginCookie(app, DEMO_USERS.suresh);
    expect((await get(suresh, '/api/catalog/items')).status).toBe(403);
  });
});
