import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { disconnectAll, prismaAdmin } from '../../src/db/prisma.js';
import { setAiEnabled } from '../../src/ai/gemini.js';
import { assistantResponseSchema } from '../../src/modules/assistant/assistant.schemas.js';
import { clearSessions } from '../../src/modules/assistant/sessions.js';
import { installFakeGemini } from '../helpers/fakeGemini.js';
import { DEMO_USERS, loginCookie } from '../helpers/auth.js';

const app = createApp();
let rohan;
let gemini;

beforeAll(async () => {
  setAiEnabled(true);
  rohan = await loginCookie(app, DEMO_USERS.rohan);
});
afterEach(() => {
  gemini?.restore();
  gemini = null;
  setAiEnabled(true);
  clearSessions();
});
afterAll(disconnectAll);

const ask = (body, cookie = rohan) =>
  request(app).post('/api/ai/assistant').set('Cookie', cookie).send(body);

const need = (category, keyword, quantity, maxUnitPrice = null) => ({
  category,
  keywords: [keyword],
  quantity,
  maxUnitPrice,
  specs: [],
});
const extractReply = (needs, extra = {}) => ({
  needs,
  budget: null,
  requiredBy: null,
  location: null,
  missing: [],
  ...extra,
});

const PUNE =
  'We are setting up 20 new seats at the Pune office: a laptop, monitor, dock and chair for each. Budget 16 lakh before GST, needed by 16 Dec.';
const PUNE_EXTRACT = extractReply(
  [
    need('Laptops', 'laptop', 20),
    need('Monitors', 'monitor', 20),
    need('Docks', 'dock', 20),
    need('Chairs', 'chair', 20),
  ],
  { budget: 1600000, requiredBy: '2026-12-16', location: 'Pune office' },
);
const choice = (needIndex, sku, reason = 'Fits the need') => ({ needIndex, sku, reason });

describe('POST /api/ai/assistant: Pune request (scenario 13)', () => {
  it('4 items, 15,06,000, within budget, 94,000 under, chairs 12 + 8', async () => {
    gemini = installFakeGemini([
      PUNE_EXTRACT,
      {
        choices: [
          choice(0, 'VL-14', '16 GB RAM, 512 GB SSD; 3-year on-site warranty'),
          choice(1, 'CV-24'),
          choice(2, 'DK-C1'),
          choice(3, 'EL-T2', 'Mesh back; 5-year warranty'),
        ],
      },
    ]);
    const res = await ask({ message: PUNE });

    expect(res.status).toBe(200);
    expect(() => assistantResponseSchema.parse(res.body)).not.toThrow();
    expect(res.body.recommendations.map((r) => [r.sku, r.quantity, r.unitPrice])).toEqual([
      ['VL-14', 20, 52700],
      ['CV-24', 20, 8900],
      ['DK-C1', 20, 7500],
      ['EL-T2', 20, 6200],
    ]);
    expect(res.body).toMatchObject({
      quantity: 20,
      budget: 1600000,
      budgetSource: 'STATED',
      orderSubtotal: 1506000,
      withinBudget: true,
      budgetDifference: 94000,
      clarifyingQuestion: null,
      fallback: false,
      unmatched: [],
    });
    expect(res.body.recommendations[0].reason).toBe(
      '16 GB RAM, 512 GB SSD; 3-year on-site warranty',
    );
    expect(res.body.recommendations[3].split).toEqual({
      now: 12,
      later: 8,
      laterDate: '2026-12-05',
    });
    expect(res.body.sessionId).toEqual(expect.any(String));
  });

  it('the model never sees prices, and the request text is sent as masked data', async () => {
    gemini = installFakeGemini([
      PUNE_EXTRACT,
      { choices: [0, 1, 2, 3].map((i) => choice(i, ['VL-14', 'CV-24', 'DK-C1', 'EL-T2'][i])) },
    ]);
    await ask({ message: `${PUNE} Contact rohan.mehta@meridian-ind.example` });
    expect(gemini.calls).toHaveLength(2);
    expect(gemini.calls[0].contents).toContain('r***@meridian-ind.example');
    expect(gemini.calls[0].contents).not.toContain('rohan.mehta@');
    const chooseInput = gemini.calls[1].contents;
    expect(chooseInput).toContain('"shortlist"');
    expect(chooseInput).not.toMatch(/unitPrice|listPrice|tiers|52700|5270000/);
  });

  it('a SKU that was not on the shortlist is rejected and the best match is used', async () => {
    gemini = installFakeGemini([
      extractReply([need('Laptops', 'laptop', 5)]),
      { choices: [choice(0, 'XX-FAKE', 'Made up')] },
    ]);
    const res = await ask({ message: 'Need 5 laptops' });
    expect(res.body.recommendations[0]).toMatchObject({ sku: 'VL-14', unitPrice: 54900 });
    expect(res.body.warnings.some((w) => w.includes('not on your contract shortlist'))).toBe(true);
  });
});

describe('limits, clarifying questions and grounding', () => {
  it('headsets under 3,000: unmatched, HS-H200 is 450 above, no second model call (scenario 14)', async () => {
    gemini = installFakeGemini([extractReply([need('Headsets', 'headset', 20, 3000)])]);
    const res = await ask({ message: 'Add 20 headsets under INR 3,000 each' });

    expect(res.status).toBe(200);
    expect(gemini.calls).toHaveLength(1);
    expect(res.body.recommendations).toEqual([]);
    expect(res.body.unmatched).toHaveLength(1);
    expect(res.body.unmatched[0]).toMatchObject({
      need: 'headsets',
      maxUnitPrice: 3000,
      closest: { sku: 'HS-H200', unitPrice: 3450, aboveLimitBy: 450 },
      quoteRequest: { approver: 'Procurement manager' },
    });
    // No budget given: the cost center's remaining budget is used and said so.
    expect(res.body.budgetSource).toBe('COST_CENTER');
    expect(res.body.interpretedRequirement).toContain('left in CC-PUN-IT');
  });

  it('paper with no quantity -> clarifying question, no recommendations (scenario 15)', async () => {
    gemini = installFakeGemini([
      extractReply([need('Paper', 'paper', null)], {
        location: 'Pune office',
        missing: ['quantity'],
      }),
    ]);
    const res = await ask({ message: 'Order paper for the Pune office' });

    expect(res.status).toBe(200);
    expect(gemini.calls).toHaveLength(1);
    expect(res.body).toMatchObject({
      clarifyingQuestion: 'How many boxes of paper does the Pune office need?',
      recommendations: [],
      fallback: false,
    });
    expect(() => assistantResponseSchema.parse(res.body)).not.toThrow();
  });

  it('the answer to the question continues the session (last turns sent to the model)', async () => {
    gemini = installFakeGemini([
      extractReply([need('Paper', 'paper', null)], { location: 'Pune office' }),
      extractReply([need('Paper', 'paper', 25)], { location: 'Pune office' }),
      { choices: [choice(0, 'PP-A4', 'A4, 75 GSM')] },
    ]);
    const first = await ask({ message: 'Order paper for the Pune office' });
    const second = await ask({ message: '25 boxes', sessionId: first.body.sessionId });

    expect(gemini.calls[1].contents).toContain('Order paper for the Pune office');
    expect(second.body.recommendations[0]).toMatchObject({
      sku: 'PP-A4',
      quantity: 25,
      unitPrice: 1120,
      lineTotal: 28000,
    });
  });

  it('another user cannot continue my session', async () => {
    gemini = installFakeGemini([
      extractReply([need('Paper', 'paper', null)]),
      extractReply([need('Paper', 'paper', null)]),
    ]);
    const mine = await ask({ message: 'Order paper please' });
    const meera = await loginCookie(app, DEMO_USERS.meera);
    await ask({ message: 'how many?', sessionId: mine.body.sessionId }, meera);
    expect(gemini.calls[1].contents).not.toContain('Order paper please');
  });

  it('a quantity the buyer never wrote is not used: it asks instead', async () => {
    gemini = installFakeGemini([extractReply([need('Laptops', 'laptop', 30)])]);
    const res = await ask({ message: 'We need laptops for the new joiners' });
    expect(res.body.clarifyingQuestion).toBe('How many laptops do you need?');
    expect(res.body.recommendations).toEqual([]);
  });
});

describe('fallback (scenario 19 and H6)', () => {
  it('AI switched off -> fallback true with plain catalogue results, model never called', async () => {
    gemini = installFakeGemini([]);
    setAiEnabled(false);
    const res = await ask({ message: 'Need 20 laptops for Pune' });

    expect(res.status).toBe(200);
    expect(gemini.calls).toHaveLength(0);
    expect(res.body.fallback).toBe(true);
    expect(res.body.recommendations).toEqual([]);
    expect(res.body.catalogResults.map((r) => r.sku)).toContain('VL-14');
    expect(res.body.warnings[0]).toContain('switched off');
    expect(() => assistantResponseSchema.parse(res.body)).not.toThrow();
  });

  it('invalid model reply twice -> retried once, then fallback', async () => {
    gemini = installFakeGemini(['not json', { needs: 'wrong shape' }]);
    const res = await ask({ message: 'Need 20 laptops for Pune' });
    expect(gemini.calls).toHaveLength(2);
    expect(res.body.fallback).toBe(true);
    expect(res.body.catalogResults.map((r) => r.sku)).toContain('VL-14');
  });

  it('invalid then valid -> normal answer after one retry', async () => {
    gemini = installFakeGemini([
      'not json',
      extractReply([need('Laptops', 'laptop', 5)]),
      { choices: [choice(0, 'VL-14')] },
    ]);
    const res = await ask({ message: 'Need 5 laptops' });
    expect(res.body.fallback).toBe(false);
    expect(res.body.recommendations[0].sku).toBe('VL-14');
  });

  it('choose call fails -> fallback uses the extracted needs, priced at their quantity', async () => {
    gemini = installFakeGemini([
      extractReply([need('Laptops', 'laptop', 50)]),
      { error: { status: 400 } },
    ]);
    const res = await ask({ message: '50 laptops please' });
    expect(res.body.fallback).toBe(true);
    expect(res.body.catalogResults[0]).toMatchObject({
      sku: 'VL-14',
      quantity: 50,
      unitPrice: 50500,
    });
  });

  it('logs every request to AiInteraction, masked, with the fallback flag', async () => {
    gemini = installFakeGemini([]);
    setAiEnabled(false);
    const before = new Date();
    await ask({ message: 'Laptops for GSTIN 36ABCDE1234F1Z5 please' });
    const row = await prismaAdmin.aiInteraction.findFirst({
      where: { module: 'ASSISTANT', createdAt: { gte: before } },
      orderBy: { createdAt: 'desc' },
    });
    expect(row).toMatchObject({ fallbackUsed: true });
    expect(row.questionMasked).toContain('36ABCDE****F1Z5');
    expect(JSON.stringify(row)).not.toContain('36ABCDE1234F1Z5');
  });
});

describe('access and validation', () => {
  it('only buyers may use it', async () => {
    const neeraj = await loginCookie(app, DEMO_USERS.neeraj);
    expect((await ask({ message: 'Need 5 laptops' }, neeraj)).status).toBe(403);
    expect((await request(app).post('/api/ai/assistant').send({ message: 'x' })).status).toBe(401);
  });

  it('rejects an empty message with a clear text', async () => {
    const res = await ask({ message: ' ' });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe('Please describe what you need in a few words.');
  });

  it('Zenith only gets its own contract items', async () => {
    const anand = await loginCookie(app, DEMO_USERS.anand);
    gemini = installFakeGemini([extractReply([need('Monitors', 'monitor', 5)])]);
    const res = await ask({ message: 'Need 5 monitors' }, anand);
    // CV-24 is not on Zenith's contract, so nothing can be recommended.
    expect(res.body.recommendations).toEqual([]);
    expect(res.body.unmatched[0]).toMatchObject({ need: 'monitors', closest: null });
  });
});
