// AI-B knowledge assistant (design doc section 8):
//   1. rewrite a follow-up into a standalone question (model, only when there are earlier turns)
//   2. filter documents in SQL, then rank chunks by similarity (retriever.js)
//   3. top score under the threshold -> honest "not found", without calling the model
//   4. grounded answer from numbered excerpts (model); citations checked; sources and
//      confidence built by code
// If the model is unavailable, the buyer still gets the most relevant excerpts (fallback).
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { withOrg } from '../../db/withOrg.js';
import { business } from '../../config/business.js';
import { AiUnavailableError, generateJson } from '../../ai/gemini.js';
import { embedQuery } from '../../ai/embeddings.js';
import { logAiInteraction } from '../../ai/aiLog.js';
import { audit } from '../../utils/audit.js';
import { parseIsoDate, toIsoDate, today } from '../../utils/dates.js';
import { maskText } from '../../utils/mask.js';
import { buildSources, decideConfidence, NOT_FOUND_ANSWER, validCitations } from './confidence.js';
import { audiencesFor, retrieve } from './retriever.js';
import { getTurns, rememberTurn } from './sessions.js';

const settings = business.ai.retrieval;

const rewriteSchema = z.object({ standaloneQuestion: z.string().min(3).max(500) });
const answerSchema = z.object({
  answer: z.string().min(1).max(3000),
  citedExcerpts: z.array(z.number().int()),
  answerable: z.boolean(),
  directlyStated: z.boolean(),
});

const FALLBACK_NOTE = {
  DISABLED: 'The AI assistant is switched off',
  NO_KEY: 'The AI assistant is not set up on this server',
  TIMEOUT: 'The AI assistant took too long to answer',
  RATE_LIMITED: 'The AI assistant is busy right now',
  INVALID_OUTPUT: 'The AI assistant gave an answer we could not use',
  UPSTREAM: 'The AI assistant could not be reached',
};

const round3 = (n) => Math.round(n * 1000) / 1000;
const snippet = (text, max = 400) =>
  text.length > max ? `${text.slice(0, max).trimEnd()}…` : text;

/** Excerpts for the right-hand panel (what was retrieved, with scores). */
const retrievedJson = (chunks, cited = []) =>
  chunks.map((c, i) => ({
    excerpt: i + 1,
    document: c.title,
    section: c.section,
    version: c.version,
    score: round3(c.score),
    cited: cited.includes(i + 1),
    text: c.text,
  }));

/** Step 1: a standalone question (follow-ups are rewritten with the earlier turns). */
async function standaloneQuestion(question, turns) {
  if (turns.length === 0) return { standalone: question, rewriteFailed: false };
  try {
    const { data } = await generateJson({
      promptName: 'knowledge_rewrite',
      input: { earlierQuestions: turns.map((t) => t.standalone), followUp: question },
      schema: rewriteSchema,
    });
    return { standalone: data.standaloneQuestion.trim(), rewriteFailed: false };
  } catch (err) {
    if (!(err instanceof AiUnavailableError)) throw err;
    // Without the model, search with the previous question and the follow-up together.
    return { standalone: `${turns.at(-1).standalone} ${question}`, rewriteFailed: true };
  }
}

/** Organisation name and code for the filters panel. */
const companyOf = (user) =>
  withOrg(user.organizationId, (tx) =>
    tx.organization.findUnique({
      where: { id: user.organizationId },
      select: { legalName: true, orgCode: true },
    }),
  );

/**
 * POST /api/ai/knowledge/ask
 * @param input { question, sessionId?, filters?: { asOf?, documentTypes? } }
 */
export async function ask(user, input) {
  const startedAt = Date.now();
  const sessionId = input.sessionId ?? randomUUID();
  const question = input.question.trim();
  const asOf = input.filters?.asOf ? parseIsoDate(input.filters.asOf) : today();
  const audiences = audiencesFor(user.roles);
  const documentTypes = input.filters?.documentTypes ?? [];
  const company = await companyOf(user);
  const filters = {
    asOf: toIsoDate(asOf),
    company: company.legalName,
    audiences,
    documentTypes,
    status: 'APPROVED',
  };

  const turns = getTurns(user.id, sessionId);
  const { standalone, rewriteFailed } = await standaloneQuestion(question, turns);

  const base = {
    sessionId,
    question,
    standaloneQuestion: standalone,
    isFollowUp: turns.length > 0,
    asOf: filters.asOf,
    filters,
  };

  const finish = async (body, { confidenceLog, sources = body.sources }) => {
    rememberTurn(user.id, sessionId, { question, standalone });
    const latencyMs = Date.now() - startedAt;
    await logAiInteraction(user, {
      module: 'KNOWLEDGE',
      question: standalone === question ? question : `${question} (as: ${standalone})`,
      response: {
        answer: body.answer,
        confidence: body.confidence,
        followUpRequired: body.followUpRequired,
      },
      sources,
      confidence: confidenceLog,
      latencyMs,
      fallbackUsed: body.fallback,
    });
    return { ...body, latencyMs };
  };

  // Step 2: search (local embeddings + filtered pgvector query).
  let chunks;
  try {
    const queryVector = await embedQuery(standalone);
    chunks = await withOrg(user.organizationId, (tx) =>
      retrieve(tx, {
        organizationId: user.organizationId,
        audiences,
        asOf,
        queryVector,
        topK: settings.topK,
        docTypes: documentTypes,
      }),
    );
  } catch (err) {
    console.error('[knowledge] search failed:', maskText(err?.message ?? String(err)));
    return finish(
      {
        ...base,
        answer:
          'Document search is not available right now. Please try again in a moment, or send your question to your account manager.',
        confidence: 'LOW',
        sources: [],
        followUpRequired: true,
        notFound: true,
        fallback: true,
        fallbackReason: 'Document search is not available.',
        retrieved: [],
      },
      { confidenceLog: 'NOT_FOUND' },
    );
  }

  const topScore = chunks[0]?.score ?? 0;
  const notFound = (extra = {}) => ({
    ...base,
    answer: NOT_FOUND_ANSWER,
    confidence: 'LOW',
    sources: [],
    followUpRequired: true,
    notFound: true,
    fallback: rewriteFailed,
    retrieved: retrievedJson(chunks),
    ...extra,
  });

  // Step 3: nothing relevant enough -> not found, and the model is never called.
  if (topScore < settings.minScore) {
    return finish(notFound(), { confidenceLog: 'NOT_FOUND' });
  }

  // Step 4: grounded answer from numbered excerpts.
  let reply;
  try {
    ({ data: reply } = await generateJson({
      promptName: 'knowledge_answer',
      input: {
        question: standalone,
        evidence: chunks.map((c, i) => ({
          excerpt: i + 1,
          document: c.title,
          section: c.section,
          version: c.version,
          text: c.text,
        })),
      },
      schema: answerSchema,
    }));
  } catch (err) {
    if (!(err instanceof AiUnavailableError)) throw err;
    // Fallback: show what the most relevant approved documents say, word for word.
    const top = chunks.slice(0, 2);
    const answer = [
      `${FALLBACK_NOTE[err.reason] ?? 'The AI assistant is not available'}, so here is what the approved documents say:`,
      ...top.map(
        (c) => `• ${c.title} (${c.section}, version ${c.version}): ${snippet(c.text, 300)}`,
      ),
    ].join('\n');
    return finish(
      {
        ...base,
        answer,
        confidence: 'LOW',
        sources: buildSources(top),
        followUpRequired: true,
        notFound: false,
        fallback: true,
        fallbackReason: FALLBACK_NOTE[err.reason],
        retrieved: retrievedJson(chunks, [1, 2].slice(0, top.length)),
      },
      { confidenceLog: 'LOW' },
    );
  }

  // Check the citations: only excerpts that were actually sent count.
  const cited = validCitations(reply.citedExcerpts, chunks.length);
  const citedChunks = cited.map((n) => chunks[n - 1]);
  const decision = decideConfidence({
    topScore,
    citedScores: citedChunks.map((c) => c.score),
    answerable: reply.answerable,
    directlyStated: reply.directlyStated,
    thresholds: settings,
  });
  if (decision.notFound) {
    return finish(notFound(), { confidenceLog: 'NOT_FOUND' });
  }

  return finish(
    {
      ...base,
      answer: reply.answer.trim(),
      confidence: decision.confidence,
      sources: buildSources(citedChunks),
      followUpRequired: decision.followUpRequired,
      notFound: false,
      fallback: rewriteFailed,
      retrieved: retrievedJson(chunks, cited),
    },
    { confidenceLog: decision.confidence },
  );
}

/**
 * POST /api/ai/knowledge/escalate: sends an unanswered question to the account manager.
 * Recorded in the audit log (masked); the user gets a reference and a notification.
 */
export function escalate(user, { question, sessionId }) {
  const reference = `KQ-${randomUUID().slice(0, 8).toUpperCase()}`;
  return withOrg(user.organizationId, async (tx) => {
    await audit(tx, {
      organizationId: user.organizationId,
      actorId: user.id,
      action: 'KNOWLEDGE_QUESTION_ESCALATED',
      entity: 'KnowledgeQuestion',
      entityId: reference,
      details: { question: maskText(question), sessionId: sessionId ?? null },
    });
    await tx.notification.create({
      data: {
        organizationId: user.organizationId,
        userId: user.id,
        type: 'KNOWLEDGE_ESCALATED',
        message: `Your question was sent to your account manager (reference ${reference}). You will get an answer within one working day.`,
        link: '/ask',
      },
    });
    return {
      reference,
      message: `Sent to your account manager. Reference ${reference}; expect an answer within one working day.`,
    };
  });
}
