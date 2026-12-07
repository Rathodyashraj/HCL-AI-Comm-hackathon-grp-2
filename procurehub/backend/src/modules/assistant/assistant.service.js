// AI-A buying assistant (design doc section 7). The model does two narrow jobs: read the request
// (extract.js) and pick one SKU per need from a code-built shortlist (choose.js). Code does the
// search, every number, every limit check and the final JSON (compose.js).
import { randomUUID } from 'node:crypto';
import { withOrg } from '../../db/withOrg.js';
import { business } from '../../config/business.js';
import { AiUnavailableError } from '../../ai/gemini.js';
import { logAiInteraction } from '../../ai/aiLog.js';
import { maskText } from '../../utils/mask.js';
import { loadPricingContext } from '../catalog/priceBook.js';
import { stockStatus } from '../catalog/stock.js';
import { assistantResponseSchema } from './assistant.schemas.js';
import { extractNeeds } from './extract.js';
import { keywordsFromText, searchContractItems } from './search.js';
import { chooseItems } from './choose.js';
import {
  clarifyingQuestion,
  composeRecommendation,
  needLabel,
  planNeed,
  rupeeAmountToPaise,
  toCatalogResults,
} from './compose.js';
import { getTurns, rememberTurn } from './sessions.js';

const { shortlistSize, fallbackResults } = business.ai.assistant;

const FALLBACK_REASONS = {
  DISABLED: 'The AI assistant is switched off.',
  NO_KEY: 'The AI assistant is not set up on this server.',
  TIMEOUT: 'The AI assistant took too long to answer.',
  RATE_LIMITED: 'The AI assistant is busy right now.',
  INVALID_OUTPUT: 'The AI assistant gave an answer we could not use.',
  UPSTREAM: 'The AI assistant could not be reached.',
};

/** Step 1: the buyer's cost center (remaining budget), today's pricing context and categories. */
function loadContext(user) {
  return withOrg(user.organizationId, async (tx) => {
    const ctx = await loadPricingContext(tx, user.organizationId);
    const [me, categoryRows] = await Promise.all([
      tx.user.findUnique({
        where: { id: user.id },
        select: { costCenter: { select: { code: true, annualBudget: true, spent: true } } },
      }),
      tx.catalogItem.groupBy({
        by: ['category'],
        where: { status: 'ACTIVE' },
        orderBy: { category: 'asc' },
      }),
    ]);
    const cc = me?.costCenter;
    return {
      ctx,
      categories: categoryRows.map((r) => r.category),
      costCenter: cc ? { code: cc.code, remaining: cc.annualBudget - cc.spent } : null,
    };
  });
}

/** Step 4: top contract items per need (one short transaction, no model call inside). */
function searchNeeds(user, ctx, needs) {
  return withOrg(user.organizationId, (tx) =>
    Promise.all(needs.map((need) => searchContractItems(tx, ctx, need, shortlistSize))),
  );
}

const emptyAnswer = {
  quantity: 0,
  budget: null,
  budgetSource: 'NONE',
  recommendations: [],
  orderSubtotal: 0,
  withinBudget: null,
  budgetDifference: null,
  warnings: [],
  unmatched: [],
  clarifyingQuestion: null,
  fallback: false,
  catalogResults: [],
};

/** Plain catalogue search used when the model is unavailable (scenario 19). */
async function fallbackAnswer(user, context, message, extracted, err) {
  let results;
  let searchedFor;
  if (extracted?.candidates) {
    // The request was understood: show catalogue results for each extracted need.
    searchedFor = extracted.needs.map(needLabel).join(', ');
    const seen = new Set();
    results = extracted.needs
      .flatMap((need, i) => toCatalogResults(extracted.candidates[i], need.quantity ?? 1))
      .filter((r) => !seen.has(r.sku) && seen.add(r.sku));
  } else {
    // Mask first: keywords are lower-cased, which would hide a GSTIN or PAN from the masker.
    const keywords = keywordsFromText(maskText(message));
    searchedFor = keywords.join(' ');
    const candidates = keywords.length
      ? await withOrg(user.organizationId, (tx) =>
          searchContractItems(tx, context.ctx, { keywords, category: null }, fallbackResults),
        )
      : [];
    results = toCatalogResults(candidates, 1);
  }
  results = results.slice(0, fallbackResults);

  const why = FALLBACK_REASONS[err.reason] ?? FALLBACK_REASONS.UPSTREAM;
  return {
    ...emptyAnswer,
    interpretedRequirement: results.length
      ? `Here are contract catalogue results for "${searchedFor}" instead.`
      : `No contract items matched "${searchedFor || 'your request'}". Try the catalogue search.`,
    warnings: [`${why} You can still pick items from these results or the catalogue.`],
    fallback: true,
    catalogResults: results,
  };
}

/** Steps 2 to 6. Throws AiUnavailableError (with what was understood so far) for the fallback. */
async function runPipeline(user, context, message, earlierTurns, progress) {
  // Step 2: extract (model call 1) and ground every number in the buyer's words.
  const { need, dropped } = await extractNeeds({
    message,
    earlierTurns,
    categories: context.categories,
    today: context.ctx.day,
  });
  const needs = need.needs.map((n) => ({ ...n, maxUnitPrice: rupeeAmountToPaise(n.maxUnitPrice) }));
  const candidates = await searchNeeds(user, context.ctx, needs);
  Object.assign(progress, { needs, candidates });

  // Step 3: clarify when a quantity or the product itself is missing.
  const missingQty = needs.map((n, i) => ({ n, i })).filter(({ n }) => n.quantity === null);
  if (needs.length === 0 || missingQty.length > 0) {
    const asked = missingQty.map(({ n }) => n);
    const labels = needs.map(needLabel).join(', ');
    return {
      ...emptyAnswer,
      interpretedRequirement: needs.length
        ? `${labels}${need.location ? ` for ${need.location}` : ''}: quantity not given`
        : 'No product found in the request',
      clarifyingQuestion: clarifyingQuestion({
        needs: asked,
        units: missingQty.map(({ i }) => candidates[i][0]?.unit ?? null),
        location: need.location,
      }),
    };
  }

  // Budget: the buyer's own figure, else the cost center's remaining budget (said so in the text).
  const notes = [];
  if (dropped.some((d) => d.startsWith('maxUnitPrice') || d === 'budget')) {
    notes.push('A price or budget figure could not be found in your message, so it was not used.');
  }
  const stated = rupeeAmountToPaise(need.budget);
  const budget = stated
    ? { amount: stated, source: 'STATED', costCenter: context.costCenter }
    : context.costCenter
      ? {
          amount: context.costCenter.remaining,
          source: 'COST_CENTER',
          costCenter: context.costCenter,
        }
      : { amount: null, source: 'NONE', costCenter: null };

  // Price limits, then model call 2 on the needs that have something to choose from.
  const plans = needs.map((n, i) => planNeed(n, candidates[i]));
  const tasks = plans
    .map((plan, i) => ({ plan, needIndex: i, need: needs[i] }))
    .filter(({ plan }) => plan.kind === 'CHOOSE')
    .map(({ plan, needIndex, need: n }) => ({
      needIndex,
      need: n,
      candidates: plan.candidates.map((c) => ({ ...c, stockStatus: stockStatus(c.stock) })),
    }));
  const { picks, rejected } = await chooseItems(tasks);
  for (const i of rejected) {
    notes.push(
      `The suggested ${needLabel(needs[i])} was not on your contract shortlist, so the best catalogue match is shown instead.`,
    );
  }

  // Step 6: all numbers by code.
  return composeRecommendation({
    needs,
    plans,
    picks,
    budget,
    today: context.ctx.day,
    requiredBy: need.requiredBy,
    location: need.location,
    notes,
  });
}

/**
 * POST /api/ai/assistant
 * @param user { id, organizationId } from the JWT
 */
export async function ask(user, { message, sessionId }) {
  const startedAt = Date.now();
  const sid = sessionId ?? randomUUID();
  const earlierTurns = getTurns(user.id, sid);
  const context = await loadContext(user);

  let answer;
  const progress = {};
  try {
    answer = await runPipeline(user, context, message, earlierTurns, progress);
  } catch (err) {
    if (!(err instanceof AiUnavailableError)) throw err;
    answer = await fallbackAnswer(user, context, message, progress, err);
  }

  // Step 7: the final object must match the contract, whatever path produced it.
  const response = assistantResponseSchema.parse({ sessionId: sid, ...answer });

  rememberTurn(user.id, sid, {
    message,
    understood: response.clarifyingQuestion
      ? `${response.interpretedRequirement}. Asked: ${response.clarifyingQuestion}`
      : response.interpretedRequirement,
  });

  try {
    await logAiInteraction(user, {
      module: 'ASSISTANT',
      question: message,
      response,
      latencyMs: Date.now() - startedAt,
      fallbackUsed: response.fallback,
    });
  } catch (err) {
    // The audit row must not cost the buyer their answer.
    console.error('[ai] could not log assistant interaction:', maskText(String(err?.message)));
  }
  return response;
}
