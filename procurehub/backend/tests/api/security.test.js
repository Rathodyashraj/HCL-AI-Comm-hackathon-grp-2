// Security pass: every endpoint needs a signed-in user (except the public ones), checks the role,
// and errors never leak stack traces or SQL.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { disconnectAll } from '../../src/db/prisma.js';
import { DEMO_USERS, loginCookie } from '../helpers/auth.js';

const app = createApp();
afterAll(disconnectAll);

const ID = '00000000-0000-4000-8000-000000000000';

// Every API endpoint except the public ones (health, register, login, logout).
const PROTECTED = [
  ['get', '/api/auth/me'],
  ['post', `/api/dev/verify-gstin/${ID}`],
  ['get', '/api/catalog/categories'],
  ['get', '/api/catalog/items'],
  ['get', '/api/catalog/items/VL-14'],
  ['get', '/api/catalog/items/VL-14/price?qty=1'],
  ['get', '/api/cart'],
  ['delete', '/api/cart'],
  ['post', '/api/cart/items'],
  ['put', '/api/cart/items/VL-14'],
  ['delete', '/api/cart/items/VL-14'],
  ['get', '/api/requisitions/form-options'],
  ['post', '/api/requisitions/preview'],
  ['post', '/api/requisitions'],
  ['get', '/api/requisitions'],
  ['get', `/api/requisitions/${ID}`],
  ['get', `/api/requisitions/${ID}/preview`],
  ['patch', `/api/requisitions/${ID}`],
  ['delete', `/api/requisitions/${ID}`],
  ['post', `/api/requisitions/${ID}/submit`],
  ['get', '/api/approvals'],
  ['get', `/api/approvals/${ID}`],
  ['post', `/api/approvals/${ID}/decision`],
  ['get', '/api/purchase-orders'],
  ['get', `/api/purchase-orders/${ID}`],
  ['post', `/api/purchase-orders/${ID}/receipts`],
  ['get', '/api/notifications'],
  ['post', '/api/notifications/read-all'],
  ['post', `/api/notifications/${ID}/read`],
  ['get', '/api/invoices'],
  ['get', '/api/invoices/summary'],
  ['get', `/api/invoices/${ID}`],
  ['post', `/api/invoices/${ID}/release`],
  ['post', `/api/invoices/${ID}/resolve`],
  ['post', '/api/ai/assistant'],
  ['post', '/api/ai/knowledge/ask'],
  ['post', '/api/ai/knowledge/escalate'],
  ['get', '/api/knowledge/documents'],
  ['post', '/api/knowledge/documents'],
  ['post', `/api/knowledge/documents/${ID}/reindex`],
];

describe('every non-public endpoint requires sign-in', () => {
  it.each(PROTECTED)('%s %s -> 401 without a session', async (method, path) => {
    const res = await request(app)[method](path).send({});
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('a forged or tampered session cookie is refused', async () => {
    const real = await loginCookie(app, DEMO_USERS.rohan);
    const token = real[0].split(';')[0].split('=')[1];
    const [header, payload] = token.split('.');
    const tampered = `ph_session=${header}.${payload}.invalidsignature`;
    expect((await request(app).get('/api/cart').set('Cookie', tampered)).status).toBe(401);
  });
});

describe('role checks', () => {
  let cookies;
  beforeAll(async () => {
    cookies = Object.fromEntries(
      await Promise.all(
        ['rohan', 'suresh', 'neeraj', 'admin'].map(async (k) => [
          k,
          await loginCookie(app, DEMO_USERS[k]),
        ]),
      ),
    );
  });

  // [who, method, path, expected status]
  const CASES = [
    ['suresh', 'get', '/api/catalog/items', 403], // approver -> buyer area
    ['neeraj', 'get', '/api/cart', 403], // finance -> buyer area
    ['rohan', 'get', '/api/approvals', 403], // buyer -> approver area
    ['rohan', 'get', '/api/invoices', 403], // buyer -> finance area
    ['suresh', 'get', '/api/invoices', 403], // department head is not a finance approver
    ['rohan', 'get', '/api/knowledge/documents', 403], // buyer -> admin area
    ['neeraj', 'post', `/api/purchase-orders/${ID}/receipts`, 403], // finance cannot receive goods
    ['admin', 'post', '/api/ai/assistant', 403], // AI-A is for buyers
    ['rohan', 'post', `/api/dev/verify-gstin/${ID}`, 403], // admin-only helper
  ];

  it.each(CASES)('%s: %s %s -> %i', async (who, method, path, status) => {
    const res = await request(app)[method](path).set('Cookie', cookies[who]).send({});
    expect(res.status).toBe(status);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });
});

describe('safe errors and headers', () => {
  it('validation errors list fields but never internals', async () => {
    const cookie = await loginCookie(app, DEMO_USERS.rohan);
    const res = await request(app).get('/api/catalog/items?page=-1&size=abc').set('Cookie', cookie);
    expect(res.status).toBe(400);
    const text = JSON.stringify(res.body);
    expect(text).not.toMatch(/stack|at \w+ \(|prisma|SELECT|node_modules/i);
  });

  it('a malformed id is a clean 400, not a database error', async () => {
    const cookie = await loginCookie(app, DEMO_USERS.rohan);
    const res = await request(app).get('/api/requisitions/not-a-uuid').set('Cookie', cookie);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('sets security headers and keeps the session cookie away from scripts', async () => {
    const health = await request(app).get('/api/health');
    expect(health.headers['x-content-type-options']).toBe('nosniff');
    expect(health.headers['x-powered-by']).toBeUndefined();
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: DEMO_USERS.rohan, password: 'Demo@1234' });
    expect(login.headers['set-cookie'][0]).toMatch(/HttpOnly/i);
    expect(login.headers['set-cookie'][0]).toMatch(/SameSite=Lax/i);
  });

  it('rejects oversized request bodies', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ email: 'x@y.example', password: 'a'.repeat(2 * 1024 * 1024) }));
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });
});
