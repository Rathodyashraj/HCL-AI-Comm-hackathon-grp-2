// AI-B knowledge assistant against the seeded documents. Embeddings come from the offline
// topic embedder (tests/helpers/topicEmbedder.js); the model is the fake Gemini.
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { disconnectAll, prismaAdmin } from '../../src/db/prisma.js';
import { withOrg } from '../../src/db/withOrg.js';
import { setAiEnabled } from '../../src/ai/gemini.js';
import { getPrompt } from '../../src/ai/prompts/index.js';
import { embedQuery } from '../../src/ai/embeddings.js';
import { retrieve } from '../../src/modules/knowledge/retriever.js';
import { clearSessions } from '../../src/modules/knowledge/sessions.js';
import { NOT_FOUND_ANSWER } from '../../src/modules/knowledge/confidence.js';
import { installFakeGemini } from '../helpers/fakeGemini.js';
import { DEMO_USERS, loginCookie } from '../helpers/auth.js';

const app = createApp();
const POLICY = 'Meridian Procurement Policy and Approval Matrix';

let rohan;
let anand;
let suresh;
let admin;
let meridian;
let zenith;
let gemini;

beforeAll(async () => {
  [rohan, anand, suresh, admin] = await Promise.all([
    loginCookie(app, DEMO_USERS.rohan),
    loginCookie(app, DEMO_USERS.anand),
    loginCookie(app, DEMO_USERS.suresh),
    loginCookie(app, DEMO_USERS.admin),
  ]);
  meridian = await prismaAdmin.organization.findUniqueOrThrow({ where: { orgCode: 'MI-00418' } });
  zenith = await prismaAdmin.organization.findUniqueOrThrow({ where: { orgCode: 'ZT-00207' } });
});
afterEach(() => {
  gemini?.restore();
  gemini = null;
  setAiEnabled(true);
  clearSessions();
});
afterAll(disconnectAll);

const ask = (cookie, question, extra = {}) =>
  request(app)
    .post('/api/ai/knowledge/ask')
    .set('Cookie', cookie)
    .send({ question, ...extra });

/** Every chunk a caller could ever retrieve (topK large), as "title vVersion". */
async function visibleDocs(organizationId, audiences, asOf) {
  const queryVector = await embedQuery('anything');
  const rows = await withOrg(organizationId, (tx) =>
    retrieve(tx, {
      organizationId,
      audiences,
      asOf: new Date(`${asOf}T00:00:00Z`),
      queryVector,
      topK: 500,
    }),
  );
  return [...new Set(rows.map((r) => `${r.title} v${r.version}`))].sort();
}

describe('seeded knowledge base', () => {
  it('ingests all 9 documents (Markdown and the VL-14 PDF) and indexes them', async () => {
    const docs = await prismaAdmin.knowledgeDocument.findMany({
      include: { _count: { select: { chunks: true } } },
    });
    expect(docs).toHaveLength(9);
    for (const d of docs) {
      expect(d.indexStatus, d.title).toBe('INDEXED');
      expect(d._count.chunks, d.title).toBeGreaterThan(0);
    }
  });

  it('reads the PDF page by page: each page is a section', async () => {
    const chunks = await prismaAdmin.documentChunk.findMany({
      where: { document: { sourceFile: 'knowledge/vl-14-datasheet.pdf' } },
      orderBy: { chunkNo: 'asc' },
    });
    expect(chunks.map((c) => c.section)).toEqual([
      'Overview',
      'Specifications',
      'Warranty and support',
      'Docking and accessories',
    ]);
    expect(chunks[2].chunkText).toContain('3-year on-site warranty');
  });

  it('keeps section headings on the chunks of Markdown documents', async () => {
    const sections = await prismaAdmin.documentChunk.findMany({
      where: { document: { title: POLICY, version: '2026.2' } },
      orderBy: { chunkNo: 'asc' },
      select: { section: true },
    });
    expect(sections.map((s) => s.section)).toContain('Approval matrix');
  });

  it('links the VL-14 product page to its datasheet', async () => {
    const res = await request(app).get('/api/catalog/items/VL-14').set('Cookie', rohan);
    expect(res.body.item.datasheet).not.toBeNull();
  });
});

describe('retrieval filters (in SQL, before similarity)', () => {
  it('a Meridian buyer sees Meridian and shared documents in force today, nothing else', async () => {
    expect(await visibleDocs(meridian.id, ['BUYER'], '2026-11-25')).toEqual([
      'Delivery and Goods Receipt v2026.1',
      'Invoicing and Three-way Match v2026.2',
      'Meridian Industries Trade Terms v2026.1',
      `${POLICY} v2026.2`,
      'Returns and Warranty v2026.1',
      'Vertex Business Laptop 14 Datasheet v2026.1',
    ]);
  });

  it('a Zenith user sees Zenith terms and none of Meridian documents', async () => {
    const docs = await visibleDocs(zenith.id, ['BUYER'], '2026-11-25');
    expect(docs).toContain('Zenith Textiles Trade Terms v2025.4');
    expect(docs.some((d) => d.startsWith('Meridian'))).toBe(false);
  });

  it('staff-only documents never reach company users, but are found for the STAFF audience', async () => {
    for (const audiences of [
      ['BUYER'],
      ['APPROVER'],
      ['FINANCE'],
      ['BUYER', 'APPROVER', 'FINANCE'],
    ]) {
      expect((await visibleDocs(meridian.id, audiences, '2026-11-25')).join()).not.toContain(
        'Credit Limit Review',
      );
    }
    expect(await visibleDocs(meridian.id, ['STAFF'], '2026-11-25')).toEqual([
      'Credit Limit Review Procedure v2026.1',
    ]);
  });

  it('the expired 2025.3 policy is excluded today, and was the one in force in January 2026', async () => {
    expect((await visibleDocs(meridian.id, ['BUYER'], '2026-11-25')).join()).not.toContain(
      'v2025.3',
    );
    const january = await visibleDocs(meridian.id, ['BUYER'], '2026-01-15');
    expect(january).toEqual([`${POLICY} v2025.3`]);
  });
});

describe('scenario 16: who approves an order of INR 15 lakh?', () => {
  it('answers HIGH from policy v2026.2, with sources built by code', async () => {
    gemini = installFakeGemini([
      {
        answer: 'Two approvals: the Department head first, then the Finance controller.',
        citedExcerpts: [1],
        answerable: true,
        directlyStated: true,
      },
    ]);
    const res = await ask(rohan, 'Who needs to approve an order of INR 15 lakh?');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      answer: 'Two approvals: the Department head first, then the Finance controller.',
      confidence: 'HIGH',
      followUpRequired: false,
      notFound: false,
      fallback: false,
      asOf: '2026-11-25',
    });
    expect(res.body.sources).toHaveLength(1);
    expect(res.body.sources[0]).toMatchObject({ document: POLICY, version: '2026.2' });
    expect(res.body.retrieved.every((r) => r.version !== '2025.3')).toBe(true);
    expect(res.body.retrieved[0]).toMatchObject({ excerpt: 1, cited: true });
    expect(res.body.filters).toMatchObject({
      asOf: '2026-11-25',
      company: 'Meridian Industries Private Limited',
      audiences: ['BUYER'],
    });

    // The model saw the numbered evidence and the masked question, nothing else.
    const sent = gemini.calls[0];
    expect(sent.systemInstruction).toBe(getPrompt('knowledge_answer'));
    expect(sent.contents).toContain('"excerpt": 1');
    expect(sent.contents).toContain('"version": "2026.2"');
  });

  it('drops citations of excerpts that were never sent', async () => {
    gemini = installFakeGemini([
      {
        answer: 'See the matrix.',
        citedExcerpts: [9, 2, 2],
        answerable: true,
        directlyStated: true,
      },
    ]);
    const res = await ask(rohan, 'Who needs to approve an order of INR 15 lakh?');
    expect(res.body.retrieved.filter((r) => r.cited).map((r) => r.excerpt)).toEqual([2]);
    expect(res.body.sources).toHaveLength(1);
  });

  it('the follow-up "and above 25 lakh?" is rewritten with the earlier question', async () => {
    gemini = installFakeGemini([
      {
        answer: 'Department head, then Finance controller.',
        citedExcerpts: [1],
        answerable: true,
        directlyStated: true,
      },
      { standaloneQuestion: 'Who needs to approve an order above INR 25 lakh?' },
      {
        answer: 'Department head, Finance controller, then CFO.',
        citedExcerpts: [1],
        answerable: true,
        directlyStated: true,
      },
    ]);
    const first = await ask(rohan, 'Who needs to approve an order of INR 15 lakh?');
    const second = await ask(rohan, 'and above 25 lakh?', { sessionId: first.body.sessionId });
    expect(second.body).toMatchObject({
      isFollowUp: true,
      standaloneQuestion: 'Who needs to approve an order above INR 25 lakh?',
      answer: 'Department head, Finance controller, then CFO.',
    });
    expect(gemini.calls[1].systemInstruction).toBe(getPrompt('knowledge_rewrite'));
    expect(gemini.calls[1].contents).toContain('15 lakh');
    expect(gemini.calls[2].contents).toContain('above INR 25 lakh');
  });

  it('another user cannot continue someone else’s session', async () => {
    gemini = installFakeGemini([
      { answer: 'Two approvals.', citedExcerpts: [1], answerable: true, directlyStated: true },
      { answer: 'Two approvals.', citedExcerpts: [1], answerable: true, directlyStated: true },
    ]);
    const first = await ask(rohan, 'Who needs to approve an order of INR 15 lakh?');
    const other = await ask(suresh, 'Who approves an order of INR 15 lakh?', {
      sessionId: first.body.sessionId,
    });
    expect(other.body.isFollowUp).toBe(false);
  });
});

describe('scenario 17: letter of credit (not covered)', () => {
  it('says not found and offers a follow-up, without calling the model', async () => {
    gemini = installFakeGemini([]);
    const res = await ask(rohan, 'Do you accept a letter of credit?');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      answer: NOT_FOUND_ANSWER,
      notFound: true,
      followUpRequired: true,
      sources: [],
    });
    expect(gemini.calls).toHaveLength(0);

    const log = await prismaAdmin.aiInteraction.findFirst({
      where: { module: 'KNOWLEDGE', user: { email: DEMO_USERS.rohan } },
      orderBy: { createdAt: 'desc' },
    });
    expect(log).toMatchObject({
      confidence: 'NOT_FOUND',
      questionMasked: 'Do you accept a letter of credit?',
    });
  });

  it('also says not found when the model reports the excerpts do not answer it', async () => {
    gemini = installFakeGemini([
      {
        answer: 'The documents do not say.',
        citedExcerpts: [],
        answerable: false,
        directlyStated: false,
      },
    ]);
    const res = await ask(rohan, 'How many approvers does an order need?');
    expect(res.body).toMatchObject({
      answer: NOT_FOUND_ANSWER,
      notFound: true,
      followUpRequired: true,
    });
  });

  it('the question can be sent to the account manager', async () => {
    const res = await request(app)
      .post('/api/ai/knowledge/escalate')
      .set('Cookie', rohan)
      .send({ question: 'Do you accept a letter of credit?' });
    expect(res.status).toBe(201);
    expect(res.body.reference).toMatch(/^KQ-[0-9A-F]{8}$/);
    const note = await prismaAdmin.notification.findFirst({
      where: { type: 'KNOWLEDGE_ESCALATED', user: { email: DEMO_USERS.rohan } },
      orderBy: { createdAt: 'desc' },
    });
    expect(note.message).toContain(res.body.reference);
    const event = await prismaAdmin.auditLog.findFirst({ where: { entityId: res.body.reference } });
    expect(event.action).toBe('KNOWLEDGE_QUESTION_ESCALATED');
  });
});

describe('scenario 18: payment terms differ per company', () => {
  const answer = (text) => ({
    answer: text,
    citedExcerpts: [1],
    answerable: true,
    directlyStated: true,
  });

  it('Meridian gets its Net 30 terms; Zenith gets Net 45; neither sees the other', async () => {
    gemini = installFakeGemini([answer('Net 30.'), answer('Net 45.')]);
    const m = await ask(rohan, 'What are our payment terms?');
    const z = await ask(anand, 'What are our payment terms?');

    const mDocs = m.body.retrieved.map((r) => r.document);
    const zDocs = z.body.retrieved.map((r) => r.document);
    expect(mDocs).toContain('Meridian Industries Trade Terms');
    expect(mDocs).not.toContain('Zenith Textiles Trade Terms');
    expect(zDocs).toContain('Zenith Textiles Trade Terms');
    expect(zDocs.some((d) => d.startsWith('Meridian'))).toBe(false);
    expect(gemini.calls[0].contents).toContain('Net 30');
    expect(gemini.calls[0].contents).not.toContain('Net 45');
    expect(gemini.calls[1].contents).toContain('Net 45');
    expect(gemini.calls[1].contents).not.toContain('Net 30');
  });
});

describe('scenario 19: AI off', () => {
  it('still shows the most relevant approved excerpts, marked as a fallback', async () => {
    setAiEnabled(false);
    const res = await ask(rohan, 'Who needs to approve an order of INR 15 lakh?');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      fallback: true,
      confidence: 'LOW',
      followUpRequired: true,
      notFound: false,
    });
    expect(res.body.answer).toMatch(
      /^The AI assistant is switched off, so here is what the approved documents say:/,
    );
    expect(res.body.sources[0]).toMatchObject({ document: POLICY, version: '2026.2' });
  });

  it('a model timeout or bad output also falls back', async () => {
    gemini = installFakeGemini(['not json', 'still not json']);
    const res = await ask(rohan, 'Who needs to approve an order of INR 15 lakh?');
    expect(res.body).toMatchObject({ fallback: true });
    expect(res.body.answer).toMatch(/gave an answer we could not use/);
  });
});

describe('ask: validation and access', () => {
  it('needs a question and a signed-in user', async () => {
    expect((await ask(rohan, 'hi')).status).toBe(400);
    expect(
      (await request(app).post('/api/ai/knowledge/ask').send({ question: 'Who approves?' })).status,
    ).toBe(401);
  });

  it('every role can ask (approvers see approver documents)', async () => {
    gemini = installFakeGemini([
      { answer: 'Within 48 hours.', citedExcerpts: [1], answerable: true, directlyStated: true },
    ]);
    const res = await ask(suresh, 'How long do approvers have to approve a requisition?');
    expect(res.status).toBe(200);
    expect(res.body.filters.audiences).toEqual(['APPROVER']);
  });
});

describe('Admin > Documents', () => {
  const TRAVEL = `---
title: Meridian Travel Desk Guide
doc_type: GUIDE
version: '2026.1'
effective_date: '2026-04-01'
---

## Hotel and flight limits

Staff travelling for work book flights in economy and hotels up to INR 6,000 a night through the travel desk.
`;

  it('lists company and shared documents with their status, never staff-only or other companies', async () => {
    const res = await request(app).get('/api/knowledge/documents').set('Cookie', admin);
    expect(res.status).toBe(200);
    const byKey = Object.fromEntries(res.body.items.map((d) => [`${d.title} v${d.version}`, d]));
    expect(
      Object.keys(byKey).some((k) => k.startsWith('Zenith') || k.startsWith('Credit Limit')),
    ).toBe(false);
    expect(byKey[`${POLICY} v2025.3`]).toMatchObject({
      lifecycle: 'EXPIRED',
      scope: 'COMPANY',
      canReindex: true,
    });
    expect(byKey[`${POLICY} v2026.2`]).toMatchObject({
      lifecycle: 'IN_FORCE',
      indexStatus: 'INDEXED',
    });
    expect(byKey['Returns and Warranty v2026.1']).toMatchObject({
      scope: 'SHARED',
      canReindex: false,
    });
    expect(byKey['Vertex Business Laptop 14 Datasheet v2026.1'].sourceFile).toBe(
      'vl-14-datasheet.pdf',
    );
  });

  it('uploads a Markdown document for the company; it is indexed and found only for that company', async () => {
    const res = await request(app)
      .post('/api/knowledge/documents')
      .set('Cookie', admin)
      .field('audience', 'BUYER,APPROVER')
      .attach('file', Buffer.from(TRAVEL), 'travel-guide.md');
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.document).toMatchObject({
      title: 'Meridian Travel Desk Guide',
      docType: 'GUIDE',
      scope: 'COMPANY',
      indexStatus: 'INDEXED',
      audience: ['BUYER', 'APPROVER'],
    });
    expect(res.body.document.chunkCount).toBeGreaterThan(0);

    gemini = installFakeGemini([
      {
        answer: 'Up to INR 6,000 a night.',
        citedExcerpts: [1],
        answerable: true,
        directlyStated: true,
      },
    ]);
    const m = await ask(rohan, 'What is the hotel limit for travel?');
    expect(m.body.retrieved[0].document).toBe('Meridian Travel Desk Guide');
    expect(await visibleDocs(zenith.id, ['BUYER'], '2026-11-25')).not.toContain(
      'Meridian Travel Desk Guide v2026.1',
    );

    const reindexed = await request(app)
      .post(`/api/knowledge/documents/${res.body.document.id}/reindex`)
      .set('Cookie', admin);
    expect(reindexed.status).toBe(200);
    expect(reindexed.body.document.indexStatus).toBe('INDEXED');
  });

  it('rejects unsupported files, missing metadata and staff-only audience', async () => {
    const txt = await request(app)
      .post('/api/knowledge/documents')
      .set('Cookie', admin)
      .attach('file', Buffer.from('hello'), 'notes.txt');
    expect(txt.status).toBe(400);
    expect(txt.body.error.message).toBe('Choose a Markdown (.md) or PDF file to upload.');

    const bare = await request(app)
      .post('/api/knowledge/documents')
      .set('Cookie', admin)
      .attach('file', Buffer.from('## Section\n\nSome text.'), 'bare.md');
    expect(bare.status).toBe(400);
    expect(bare.body.error.details.map((d) => d.field)).toContain('title');

    const staff = await request(app)
      .post('/api/knowledge/documents')
      .set('Cookie', admin)
      .field('audience', 'STAFF')
      .attach('file', Buffer.from(TRAVEL), 'travel.md');
    expect(staff.status).toBe(400);
  });

  it('shared documents cannot be re-indexed by a company admin', async () => {
    const shared = await prismaAdmin.knowledgeDocument.findFirstOrThrow({
      where: { title: 'Returns and Warranty' },
    });
    const res = await request(app)
      .post(`/api/knowledge/documents/${shared.id}/reindex`)
      .set('Cookie', admin);
    expect(res.status).toBe(403);
  });

  it('is for admins only', async () => {
    expect((await request(app).get('/api/knowledge/documents').set('Cookie', rohan)).status).toBe(
      403,
    );
  });
});
