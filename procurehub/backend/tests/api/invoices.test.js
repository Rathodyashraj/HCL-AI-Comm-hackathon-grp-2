import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { disconnectAll } from '../../src/db/prisma.js';
import { DEMO_USERS, loginCookie } from '../helpers/auth.js';

const app = createApp();
const inr = (rupees) => rupees * 100; // API money is integer paise

let neeraj;
let kavita;
let byNo;

beforeAll(async () => {
  [neeraj, kavita] = await Promise.all([
    loginCookie(app, DEMO_USERS.neeraj),
    loginCookie(app, DEMO_USERS.kavita),
  ]);
  const res = await request(app).get('/api/invoices').set('Cookie', neeraj);
  byNo = Object.fromEntries(res.body.items.map((i) => [i.invoiceNo, i]));
});
afterAll(disconnectAll);

const resolve = (cookie, id, action, note) =>
  request(app).post(`/api/invoices/${id}/resolve`).set('Cookie', cookie).send({ action, note });
const release = (cookie, id) =>
  request(app).post(`/api/invoices/${id}/release`).set('Cookie', cookie);

describe('scenario 12: the three seeded invoices', () => {
  it('summary tiles: open 17,22,092; ready to pay 15,41,552; on hold 1,80,540; next due 23 Dec', async () => {
    const res = await request(app).get('/api/invoices/summary').set('Cookie', neeraj);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      open: inr(1722092),
      readyToPay: inr(1541552),
      onHold: inr(180540),
      nextDue: '2026-12-23',
      counts: { open: 3, readyToPay: 2, onHold: 1 },
    });
  });

  it('INV-26-7731 is Matched, 14,53,760 incl. GST, due 23 Dec 2026', () => {
    expect(byNo['INV-26-7731']).toMatchObject({
      status: 'MATCHED',
      amount: inr(1453760),
      dueDate: '2026-12-23',
      purchaseOrder: { poNo: 'PO-MI-26-00794' },
      canRelease: true,
    });
  });

  it('INV-26-7742 is On hold at +2.0% (7,650 vs 7,500), 1,80,540, due 24 Dec', () => {
    const inv = byNo['INV-26-7742'];
    expect(inv).toMatchObject({
      status: 'ON_HOLD',
      varianceText: '+2.0%',
      amount: inr(180540),
      dueDate: '2026-12-24',
      canRelease: false,
      canResolve: true,
      canAcceptVariance: false, // Neeraj is not the Finance controller
    });
    expect(inv.holdReason).toBe(
      'DK-C1 billed at INR 7,650 against INR 7,500 on the PO (+2.0%), above the 1% tolerance.',
    );
    expect(inv.lines[0]).toMatchObject({
      sku: 'DK-C1',
      poQty: 20,
      received: 20,
      invoiced: 20,
      poUnitPrice: inr(7500),
      unitPrice: inr(7650),
      varianceText: '+2.0%',
      priceOk: false,
      qtyOk: true,
    });
  });

  it('INV-26-7758 is Matched partial, 87,792, due 25 Dec', () => {
    expect(byNo['INV-26-7758']).toMatchObject({
      status: 'MATCHED_PARTIAL',
      amount: inr(87792),
      dueDate: '2026-12-25',
    });
    expect(byNo['INV-26-7758'].lines[0]).toMatchObject({
      poQty: 20,
      received: 12,
      invoiced: 12,
      backorder: 8,
    });
  });

  it('filters by status', async () => {
    const held = await request(app).get('/api/invoices?status=ON_HOLD').set('Cookie', neeraj);
    expect(held.body.items.map((i) => i.invoiceNo)).toEqual(['INV-26-7742']);
  });
});

describe('releasing and resolving holds', () => {
  it('a held invoice cannot be released', async () => {
    const res = await release(neeraj, byNo['INV-26-7742'].id);
    expect(res.status).toBe(409);
    expect(res.body.error.message).toBe(
      'This invoice is on hold and cannot be released. DK-C1 billed at INR 7,650 against INR 7,500 on the PO (+2.0%), above the 1% tolerance.',
    );
  });

  it('neeraj (Finance) cannot accept the variance; querying the supplier keeps it on hold', async () => {
    const id = byNo['INV-26-7742'].id;
    const accept = await resolve(neeraj, id, 'ACCEPT_VARIANCE', 'Looks fine to me.');
    expect(accept.status).toBe(403);
    expect(accept.body.error.message).toBe(
      'Only the Finance controller can accept a price variance.',
    );

    expect((await resolve(neeraj, id, 'QUERY_SUPPLIER')).status).toBe(400); // note is required

    const query = await resolve(
      neeraj,
      id,
      'QUERY_SUPPLIER',
      'Asked Northstar why the dock price changed.',
    );
    expect(query.status).toBe(200);
    expect(query.body.invoice).toMatchObject({ status: 'ON_HOLD' });
    expect(query.body.invoice.resolutions).toEqual([
      expect.objectContaining({
        action: 'QUERY_SUPPLIER',
        label: 'Query sent to supplier',
        note: 'Asked Northstar why the dock price changed.',
        by: expect.objectContaining({ name: 'Neeraj Bhat' }),
      }),
    ]);
  });

  it('kavita (Finance controller) accepts the variance, then neeraj can release it', async () => {
    const id = byNo['INV-26-7742'].id;
    const seen = await request(app).get(`/api/invoices/${id}`).set('Cookie', kavita);
    expect(seen.body.invoice.canAcceptVariance).toBe(true);
    expect(seen.body.invoice.canRelease).toBe(false); // releasing is for Finance

    const accept = await resolve(
      kavita,
      id,
      'ACCEPT_VARIANCE',
      'New dock list price agreed for Q4.',
    );
    expect(accept.status).toBe(200);
    expect(accept.body.invoice).toMatchObject({
      status: 'MATCHED',
      holdReason: null,
      varianceText: '+2.0%',
    });
    expect(accept.body.invoice.resolutions.at(-1)).toMatchObject({
      action: 'ACCEPT_VARIANCE',
      by: { name: 'Kavita Rao', title: 'FINANCE_CONTROLLER' },
    });

    expect((await release(kavita, id)).status).toBe(403);
    const released = await release(neeraj, id);
    expect(released.status).toBe(200);
    expect(released.body.invoice).toMatchObject({ status: 'RELEASED', releasedBy: 'Neeraj Bhat' });
    expect((await release(neeraj, id)).status).toBe(409);
    expect((await resolve(neeraj, id, 'QUERY_SUPPLIER', 'Too late now.')).status).toBe(409);
  });

  it('a matched invoice is released and leaves the open tiles', async () => {
    const res = await release(neeraj, byNo['INV-26-7731'].id);
    expect(res.body.invoice.status).toBe('RELEASED');
    const summary = await request(app).get('/api/invoices/summary').set('Cookie', neeraj);
    expect(summary.body).toMatchObject({ open: inr(87792), onHold: 0, nextDue: '2026-12-25' });
  });
});

describe('access', () => {
  it('buyers and other approvers cannot see invoices', async () => {
    const rohan = await loginCookie(app, DEMO_USERS.rohan);
    const suresh = await loginCookie(app, DEMO_USERS.suresh);
    expect((await request(app).get('/api/invoices').set('Cookie', rohan)).status).toBe(403);
    expect((await request(app).get('/api/invoices').set('Cookie', suresh)).status).toBe(403);
  });

  it('a buyer of another company gets 403 (row-level security covers company isolation)', async () => {
    const anand = await loginCookie(app, DEMO_USERS.anand);
    expect((await request(app).get('/api/invoices').set('Cookie', anand)).status).toBe(403);
  });
});
