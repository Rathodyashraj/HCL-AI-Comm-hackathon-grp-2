// AI-A steps 3 and 6 (pure, no database, no model): every number in the assistant's answer is
// computed here from contract tiers, stock and budget. Money is BigInt paise inside and whole
// rupees in the returned JSON (the brief's response contract).
import { business } from '../../config/business.js';
import { formatINR, paiseToRupees, sumPaise } from '../../utils/money.js';
import { formatDay, toIsoDate } from '../../utils/dates.js';
import { priceLine } from '../catalog/pricing.js';
import { stockStatus } from '../catalog/stock.js';
import { splitDelivery } from '../requisitions/splitDelivery.js';
import { TITLE_LABELS } from '../requisitions/approvalRoute.js';

const QUOTE_APPROVER = TITLE_LABELS[business.offContractApproverTitle];

/** BigInt paise -> rupees as a JSON number (52700 or 1234.5). */
export const toRupees = (paise) => Number(paiseToRupees(paise));

/** A rupee amount the buyer typed (e.g. 3000 or 2999.5) -> BigInt paise, without float maths. */
export function rupeeAmountToPaise(amount) {
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0 || amount >= 1e13) {
    return null;
  }
  const [whole, fraction = ''] = amount.toFixed(2).split('.');
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0').slice(0, 2));
}

/** "laptops", "keyboards and mice", or the first keyword. */
export const needLabel = (need) =>
  (need.category ?? need.keywords?.[0] ?? 'item').toLowerCase();

/** Adds the tier price at the need's quantity and the stock status to a search candidate. */
function priced(candidate, quantity) {
  const line = priceLine({
    tiers: candidate.tiers,
    listPrice: candidate.listPrice,
    quantity: quantity ?? 1,
  });
  return { ...candidate, stockStatus: stockStatus(candidate.stock), line };
}

/**
 * Decides what the model may choose from for one need (step 3, before model call 2).
 *   CHOOSE    candidates within the buyer's price limit (or all, when there is no limit);
 *             nearMiss = true when none is within it but the closest is at most nearLimitBp over
 *   UNMATCHED nothing on contract, or everything clearly above the limit (closest is reported)
 * @param need       { quantity, maxUnitPrice (paise|null), ... }
 * @param candidates search results with tiers (BigInt) and listPrice
 */
export function planNeed(need, candidates, nearLimitBp = business.ai.assistant.nearLimitBp) {
  const list = candidates.filter((c) => c.tiers.length > 0).map((c) => priced(c, need.quantity));
  if (list.length === 0) return { kind: 'UNMATCHED', reason: 'NO_ITEMS', closest: null };

  const limit = need.maxUnitPrice;
  if (limit === null || limit === undefined) return { kind: 'CHOOSE', candidates: list };

  const within = list.filter((c) => c.line.unitPrice <= limit);
  if (within.length > 0) return { kind: 'CHOOSE', candidates: within };

  const closest = list.reduce((best, c) => (c.line.unitPrice < best.line.unitPrice ? c : best));
  const over = closest.line.unitPrice - limit;
  if (over * 10000n <= limit * BigInt(nearLimitBp)) {
    return { kind: 'CHOOSE', candidates: [closest], nearMiss: true };
  }
  return { kind: 'UNMATCHED', reason: 'ABOVE_LIMIT', closest };
}

/** "How many boxes of paper does the Pune office need?" */
export function clarifyingQuestion({ needs, units, location }) {
  if (needs.length === 0) {
    return 'What would you like to buy? Tell me the item and how many, for example "20 laptops for the Pune office".';
  }
  const phrases = needs.map((need, i) => {
    const label = needLabel(need);
    const unit = units[i];
    if (!unit || unit === 'each') return label;
    const plural = /(s|x|ch|sh)$/.test(unit) ? `${unit}es` : `${unit}s`;
    return `${plural} of ${label}`;
  });
  const what =
    phrases.length === 1
      ? phrases[0]
      : `${phrases.slice(0, -1).join(', ')} and ${phrases[phrases.length - 1]}`;
  let who = 'do you need';
  if (location) {
    const place = /\b(office|site|branch|team|plant|warehouse|factory|store|campus)\b/i.test(
      location,
    )
      ? location
      : `${location} office`;
    who = `does the ${place} need`;
  }
  return `How many ${what} ${who}?`;
}

function budgetText(budget) {
  if (budget.source === 'STATED') return `budget ${formatINR(budget.amount)} before GST`;
  if (budget.source === 'COST_CENTER') {
    return `no budget given, so using the ${formatINR(budget.amount)} left in ${budget.costCenter.code}`;
  }
  return 'no budget given';
}

/** "20 each: laptops, monitors, docks, chairs; budget INR 16,00,000 before GST; by 16 Dec 2026" */
export function interpretedRequirement({ needs, budget, requiredBy, location }) {
  const parts = [];
  const quantities = new Set(needs.map((n) => n.quantity));
  const label = (n) =>
    `${needLabel(n)}${n.maxUnitPrice ? ` (up to ${formatINR(n.maxUnitPrice)} each)` : ''}`;
  if (needs.length > 1 && quantities.size === 1) {
    parts.push(`${needs[0].quantity} each: ${needs.map(label).join(', ')}`);
  } else if (needs.length > 0) {
    parts.push(needs.map((n) => `${n.quantity} ${label(n)}`).join(', '));
  }
  parts.push(budgetText(budget));
  if (requiredBy) parts.push(`needed by ${formatDay(requiredBy)}`);
  if (location) parts.push(`deliver to ${location}`);
  return parts.join('; ');
}

/** Same seats for every item -> that number; otherwise the total number of units. */
function headlineQuantity(needs) {
  if (needs.length === 0) return 0;
  const quantities = new Set(needs.map((n) => n.quantity));
  return quantities.size === 1 ? needs[0].quantity : needs.reduce((s, n) => s + n.quantity, 0);
}

function unmatchedEntry(need, plan) {
  const label = needLabel(need);
  const limit = need.maxUnitPrice;
  if (plan.reason === 'NO_ITEMS') {
    return {
      need: label,
      quantity: need.quantity,
      maxUnitPrice: limit ? toRupees(limit) : null,
      message: `No contract item matches "${label}" in your company's catalogue, so I can't recommend one. You can ask the ${QUOTE_APPROVER.toLowerCase()} for a quote.`,
      closest: null,
      quoteRequest: { approver: QUOTE_APPROVER },
    };
  }
  const c = plan.closest;
  const above = c.line.unitPrice - limit;
  return {
    need: label,
    quantity: need.quantity,
    maxUnitPrice: toRupees(limit),
    message: `No contract ${label} is within your limit of ${formatINR(limit)} each. Closest: ${c.name} (${c.sku}) at ${formatINR(c.line.unitPrice)}, ${formatINR(above)} above the limit. A quote request needs the ${QUOTE_APPROVER.toLowerCase()}'s approval.`,
    closest: {
      sku: c.sku,
      productName: c.name,
      unitPrice: toRupees(c.line.unitPrice),
      aboveLimitBy: toRupees(above),
    },
    quoteRequest: { approver: QUOTE_APPROVER },
  };
}

/** One recommendation line plus its warnings. */
function buildLine({ item, reason, quantity, maxUnitPrice, today, requiredBy }) {
  const line = priceLine({ tiers: item.tiers, listPrice: item.listPrice, quantity });
  const warnings = [];
  const split = splitDelivery({
    quantity,
    stock: item.stock,
    leadTimeDays: item.leadTimeDays,
    today,
    requiredBy,
  });
  const who = `${item.name} (${item.sku})`;
  if (split.shipLaterQty > 0) {
    const when = `in about ${item.leadTimeDays} days (by ${formatDay(split.laterDate)})`;
    warnings.push(
      split.shipNowQty > 0
        ? `Only ${split.shipNowQty} in stock for ${who}: ${split.shipNowQty} ship now, ${split.shipLaterQty} ${when}.`
        : `${who} is out of stock: all ${quantity} ship ${when}.`,
    );
    if (split.lateForRequiredBy) {
      warnings.push(
        `The later part of ${who} arrives after your required-by date of ${formatDay(requiredBy)}.`,
      );
    }
  }
  if (!line.onContract) {
    warnings.push(
      `${who} has no contract price at ${quantity} units, so the list price is used. Off-contract lines need the ${QUOTE_APPROVER.toLowerCase()}'s approval.`,
    );
  }
  let aboveLimitBy = null;
  if (maxUnitPrice && line.unitPrice > maxUnitPrice) {
    aboveLimitBy = line.unitPrice - maxUnitPrice;
    warnings.push(
      `${who} costs ${formatINR(line.unitPrice)} each at ${quantity} units, ${formatINR(aboveLimitBy)} above your limit of ${formatINR(maxUnitPrice)}.`,
    );
  }
  return {
    lineTotal: line.lineTotal,
    warnings,
    json: {
      sku: item.sku,
      productName: item.name,
      category: item.category,
      quantity,
      unit: item.unit,
      unitPrice: toRupees(line.unitPrice),
      lineTotal: toRupees(line.lineTotal),
      reason,
      availability: stockStatus(item.stock),
      leadTimeDays: item.leadTimeDays,
      ...(split.shipLaterQty > 0 && {
        split: {
          now: split.shipNowQty,
          later: split.shipLaterQty,
          laterDate: toIsoDate(split.laterDate),
        },
      }),
      maxUnitPrice: maxUnitPrice ? toRupees(maxUnitPrice) : null,
      aboveLimitBy: aboveLimitBy === null ? null : toRupees(aboveLimitBy),
    },
  };
}

/**
 * Builds the assistant's answer (step 6).
 * @param needs    [{ category, keywords, quantity, maxUnitPrice (paise|null) }]
 * @param plans    planNeed() result per need (same order)
 * @param picks    Map(needIndex -> { item, reason }) for CHOOSE plans
 * @param budget   { amount (paise|null), source: STATED|COST_CENTER|NONE, costCenter: { code, remaining } | null }
 * @param notes    extra warnings from earlier steps
 */
export function composeRecommendation({
  needs,
  plans,
  picks,
  budget,
  today,
  requiredBy = null,
  location = null,
  notes = [],
}) {
  const warnings = [...notes];
  const unmatched = [];

  // Merge needs that ended on the same SKU, so the cart gets one line per item.
  const bySku = new Map();
  needs.forEach((need, i) => {
    const plan = plans[i];
    if (plan.kind === 'UNMATCHED') {
      unmatched.push(unmatchedEntry(need, plan));
      return;
    }
    const pick = picks.get(i);
    const existing = bySku.get(pick.item.sku);
    if (existing) {
      existing.quantity += need.quantity;
    } else {
      bySku.set(pick.item.sku, {
        item: pick.item,
        reason: pick.reason,
        quantity: need.quantity,
        maxUnitPrice: need.maxUnitPrice ?? null,
      });
    }
  });

  const lines = [...bySku.values()].map((l) => buildLine({ ...l, today, requiredBy }));
  for (const l of lines) warnings.push(...l.warnings);
  const subtotal = sumPaise(lines.map((l) => l.lineTotal));

  let withinBudget = null;
  let difference = null;
  if (budget.amount !== null) {
    withinBudget = subtotal <= budget.amount;
    difference = budget.amount - subtotal;
    if (!withinBudget) {
      warnings.push(
        `This order (${formatINR(subtotal)}) is ${formatINR(-difference)} over the budget of ${formatINR(budget.amount)}. Try fewer units or a cheaper contract item.`,
      );
    }
  }
  const cc = budget.costCenter;
  if (cc && budget.source === 'STATED' && subtotal > cc.remaining) {
    warnings.push(
      `This order (${formatINR(subtotal)}) is above the ${formatINR(cc.remaining)} left in ${cc.code}, so it could not be submitted as it is.`,
    );
  }

  return {
    interpretedRequirement: interpretedRequirement({ needs, budget, requiredBy, location }),
    quantity: headlineQuantity(needs),
    budget: budget.amount === null ? null : toRupees(budget.amount),
    budgetSource: budget.source,
    recommendations: lines.map((l) => l.json),
    orderSubtotal: toRupees(subtotal),
    withinBudget,
    budgetDifference: difference === null ? null : toRupees(difference),
    warnings,
    unmatched,
    clarifyingQuestion: null,
    fallback: false,
    catalogResults: [],
  };
}

/** Plain catalogue results for the fallback, priced by code at the given quantity. */
export function toCatalogResults(candidates, quantity = 1) {
  return candidates
    .filter((c) => c.tiers.length > 0)
    .map((c) => {
      const line = priceLine({ tiers: c.tiers, listPrice: c.listPrice, quantity });
      return {
        sku: c.sku,
        productName: c.name,
        category: c.category,
        quantity,
        unitPrice: toRupees(line.unitPrice),
        availability: stockStatus(c.stock),
        leadTimeDays: c.leadTimeDays,
      };
    });
}
