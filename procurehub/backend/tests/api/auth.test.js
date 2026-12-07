import { afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import express from 'express';
import cookieParser from 'cookie-parser';
import { createApp } from '../../src/app.js';
import { prismaAdmin, disconnectAll } from '../../src/db/prisma.js';
import { authenticate } from '../../src/middleware/authenticate.js';
import { requireRole } from '../../src/middleware/requireRole.js';
import { requireActiveOrg } from '../../src/middleware/requireActiveOrg.js';
import { errorHandler } from '../../src/middleware/errorHandler.js';
import { DEMO_USERS, loginCookie } from '../helpers/auth.js';

const app = createApp();
afterAll(disconnectAll);

const PASSWORD = 'Strong@123';

/** A registration body; override parts per test. */
function registration({ company = {}, admin = {} } = {}) {
  return {
    company: {
      legalName: 'Aurora Components Private Limited',
      companyType: 'PRIVATE_LIMITED',
      gstin: '29AAKCA1234B1Z5',
      pan: 'AAKCA1234B',
      state: 'Karnataka',
      address: '12 MG Road, Bengaluru 560001',
      paymentTermsDays: 30,
      ...company,
    },
    admin: {
      name: 'Asha Rao',
      email: 'asha.rao@aurora.example',
      mobile: '9876543210',
      password: PASSWORD,
      ...admin,
    },
  };
}

// A valid GSTIN that is not in the simulated registry.
const unregistered = (email) =>
  registration({
    company: {
      legalName: 'Riverbend Foods Private Limited',
      gstin: '27AAKCR4321J1Z9',
      pan: 'AAKCR4321J',
      state: 'Maharashtra',
    },
    admin: { email },
  });

const register = (body) => request(app).post('/api/organizations/register').send(body);

describe('POST /api/organizations/register', () => {
  it('registers a company: PENDING_VERIFICATION, then ACTIVE after the registry match', async () => {
    const res = await register(registration());
    expect(res.status).toBe(201);
    expect(res.body.organization).toMatchObject({
      legalName: 'Aurora Components Private Limited',
      status: 'ACTIVE',
      verificationNote: null,
    });
    expect(res.body.organization.orgCode).toMatch(/^AC-\d{5}$/);
    expect(res.body.user.roles).toEqual(['ADMIN', 'BUYER']);

    const events = await prismaAdmin.auditLog.findMany({
      where: { entityId: res.body.organization.id },
      orderBy: { at: 'asc' },
    });
    expect(events.map((e) => e.action)).toEqual([
      'ORGANIZATION_REGISTERED',
      'ORGANIZATION_VERIFIED',
    ]);
    // Personal data in the audit details is masked.
    expect(events[0].details.adminEmail).toBe('a***@aurora.example');
  });

  it('rejects a duplicate GSTIN with 409', async () => {
    const res = await register(
      registration({
        company: {
          legalName: 'Meridian Industries Private Limited',
          gstin: '36ABCDE1234F1Z5',
          pan: 'ABCDE1234F',
          state: 'Telangana',
        },
        admin: { email: 'someone@meridian-copy.example' },
      }),
    );
    expect(res.status).toBe(409);
    expect(res.body.error).toMatchObject({
      code: 'GSTIN_ALREADY_REGISTERED',
      message: 'This GSTIN is already registered.',
    });
  });

  it('rejects a duplicate email with 409', async () => {
    const res = await register(unregistered(DEMO_USERS.rohan));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_ALREADY_REGISTERED');
  });

  it('rejects a 14-character GSTIN with a clear message', async () => {
    const res = await register(registration({ company: { gstin: '29AAKCA1234B1Z' } }));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details).toContainEqual({
      field: 'company.gstin',
      message: 'GSTIN must be 15 characters; you entered 14.',
    });
  });

  it('rejects a PAN that does not match the GSTIN', async () => {
    const res = await register(registration({ company: { pan: 'AAKCA9999B' } }));
    expect(res.status).toBe(400);
    expect(res.body.error.details[0].field).toBe('company.pan');
  });

  it('keeps a company not in the registry pending, with the reason', async () => {
    const res = await register(unregistered('owner@riverbend.example'));
    expect(res.status).toBe(201);
    expect(res.body.organization.status).toBe('PENDING_VERIFICATION');
    expect(res.body.organization.verificationNote).toMatch(/not found in the GST registry/);
  });

  it('keeps a company pending when the legal name does not match the registry', async () => {
    const res = await register(
      registration({
        company: {
          legalName: 'Bluepeak Freight LLP',
          companyType: 'LLP',
          gstin: '27ABCFB5678D1Z2',
          pan: 'ABCFB5678D',
          state: 'Maharashtra',
        },
        admin: { email: 'owner@bluepeak.example' },
      }),
    );
    expect(res.status).toBe(201);
    expect(res.body.organization.status).toBe('PENDING_VERIFICATION');
    expect(res.body.organization.verificationNote).toMatch(/legal name does not match/);
  });
});

describe('sign-in, session and role homes', () => {
  it.each([
    ['rohan', '/catalog'],
    ['suresh', '/approvals'],
    ['neeraj', '/invoices'],
    ['admin', '/admin/documents'],
  ])('%s signs in and lands on %s', async (who, home) => {
    const cookie = await loginCookie(app, DEMO_USERS[who]);
    expect(cookie[0]).toMatch(/^ph_session=.+HttpOnly/i);
    expect(cookie[0]).toMatch(/SameSite=Lax/i);

    const me = await request(app).get('/api/auth/me').set('Cookie', cookie);
    expect(me.status).toBe(200);
    expect(me.body.user.home).toBe(home);
    expect(me.body.user.organization.orgCode).toBe('MI-00418');
    expect(me.body.user).not.toHaveProperty('passwordHash');
  });

  it('gives the same generic message for a wrong password and an unknown email', async () => {
    const wrong = await request(app)
      .post('/api/auth/login')
      .send({ email: DEMO_USERS.meera, password: 'Wrong@1234' });
    const unknown = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nobody@nowhere.example', password: 'Wrong@1234' });
    for (const res of [wrong, unknown]) {
      expect(res.status).toBe(401);
      expect(res.body.error).toEqual({
        code: 'INVALID_CREDENTIALS',
        message: 'Email or password is incorrect.',
      });
    }
  });

  it('locks the account for 15 minutes after 5 failed attempts', async () => {
    // Its own company, so no demo user gets locked.
    const email = 'owner@lakeview.example';
    const reg = await register(
      registration({
        company: {
          legalName: 'Lakeview Traders Private Limited',
          gstin: '33AAKCL5555P1Z1',
          pan: 'AAKCL5555P',
          state: 'Tamil Nadu',
        },
        admin: { email },
      }),
    );
    expect(reg.status).toBe(201);

    const attempt = (password) => request(app).post('/api/auth/login').send({ email, password });
    for (let i = 0; i < 4; i++) expect((await attempt('Wrong@1234')).status).toBe(401);

    const fifth = await attempt('Wrong@1234');
    expect(fifth.status).toBe(423);
    expect(fifth.body.error).toEqual({
      code: 'ACCOUNT_LOCKED',
      message: 'Too many failed sign-in attempts. Try again in 15 minutes.',
    });

    // Even the right password is refused while locked.
    expect((await attempt(PASSWORD)).status).toBe(423);
  });

  it('logout clears the cookie', async () => {
    const cookie = await loginCookie(app, DEMO_USERS.kavita);
    const out = await request(app).post('/api/auth/logout').set('Cookie', cookie);
    expect(out.status).toBe(204);
    expect(out.headers['set-cookie'][0]).toMatch(/ph_session=;/);
  });

  it('rejects /me without a cookie or with a forged token', async () => {
    expect((await request(app).get('/api/auth/me')).status).toBe(401);
    const forged = await request(app)
      .get('/api/auth/me')
      .set('Cookie', 'ph_session=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.bad');
    expect(forged.status).toBe(401);
    expect(forged.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('a pending company user can sign in and sees the pending status', async () => {
    const cookie = await loginCookie(app, 'owner@riverbend.example', PASSWORD);
    const me = await request(app).get('/api/auth/me').set('Cookie', cookie);
    expect(me.body.user.organization.status).toBe('PENDING_VERIFICATION');
    expect(me.body.user.home).toBe('/catalog');
  });
});

describe('role and verification guards', () => {
  // A small app with guarded routes, using the real middleware and real session cookies.
  const guarded = express();
  guarded.use(cookieParser());
  guarded.get('/approver-only', authenticate, requireRole('APPROVER', 'MANAGER'), (_req, res) =>
    res.json({ ok: true }),
  );
  guarded.get('/active-only', authenticate, requireActiveOrg, (_req, res) =>
    res.json({ ok: true }),
  );
  guarded.use(errorHandler);

  it('a buyer calling an approver route gets 403', async () => {
    const cookie = await loginCookie(app, DEMO_USERS.rohan);
    const res = await request(guarded).get('/approver-only').set('Cookie', cookie);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('an approver passes the approver route', async () => {
    const cookie = await loginCookie(app, DEMO_USERS.suresh);
    const res = await request(guarded).get('/approver-only').set('Cookie', cookie);
    expect(res.status).toBe(200);
  });

  it('a pending company is blocked by requireActiveOrg; an active one passes', async () => {
    const pending = await loginCookie(app, 'owner@riverbend.example', PASSWORD);
    const blocked = await request(guarded).get('/active-only').set('Cookie', pending);
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('ORG_PENDING_VERIFICATION');

    const active = await loginCookie(app, DEMO_USERS.rohan);
    expect((await request(guarded).get('/active-only').set('Cookie', active)).status).toBe(200);
  });
});

describe('POST /api/dev/verify-gstin/:orgId', () => {
  it('re-runs the check for the caller own company only', async () => {
    const cookie = await loginCookie(app, 'owner@riverbend.example', PASSWORD);
    const me = await request(app).get('/api/auth/me').set('Cookie', cookie);
    const ownId = me.body.user.organization.id;

    const res = await request(app).post(`/api/dev/verify-gstin/${ownId}`).set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.organization.status).toBe('PENDING_VERIFICATION');

    const meridian = await prismaAdmin.organization.findUniqueOrThrow({
      where: { orgCode: 'MI-00418' },
    });
    const other = await request(app)
      .post(`/api/dev/verify-gstin/${meridian.id}`)
      .set('Cookie', cookie);
    expect(other.status).toBe(403);
  });

  it('is for admins only', async () => {
    const cookie = await loginCookie(app, DEMO_USERS.rohan);
    const res = await request(app)
      .post('/api/dev/verify-gstin/00000000-0000-0000-0000-000000000000')
      .set('Cookie', cookie);
    expect(res.status).toBe(403);
  });
});
