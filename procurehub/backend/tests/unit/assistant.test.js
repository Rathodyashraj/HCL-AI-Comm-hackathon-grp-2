import { describe, expect, it } from 'vitest';
import { rupeesToPaise } from '../../src/utils/money.js';
import {
  clarifyingQuestion,
  composeRecommendation,
  planNeed,
  rupeeAmountToPaise,
  toCatalogResults,
} from '../../src/modules/assistant/compose.js';
import { groundExtract, numbersInText } from '../../src/modules/assistant/grounding.js';
import { keywordsFromText, toTsQuery } from '../../src/modules/assistant/search.js';
import { assistantResponseSchema } from '../../src/modules/assistant/assistant.schemas.js';

const p = rupeesToPaise;
const TODAY = new Date('2026-11-25T00:00:00.000Z');

// The brief's items as search candidates (Meridian tiers).
const item = (sku, name, category, tiers, stock, leadTimeDays, listPrice, unit = 'each') => ({
  sku,
  name,
  category,
  description: '',
  unit,
  specifications: {},
  listPrice: p(listPrice),
  stock,
  leadTimeDays,
  tiers: tiers.map(([minQty, price]) => ({ minQty, unitPrice: p(price) })),
});
const VL14 = item(
  'VL-14',
  'Vertex Business Laptop 14',
  'Laptops',
  [
    [1, 54900],
    [10, 52700],
    [50, 50500],
  ],
  120,
  3,
  62000,
);
const CV24 = item(
  'CV-24',
  'ClearView 24 Monitor',
  'Monitors',
  [
    [1, 9400],
    [10, 8900],
    [50, 8500],
  ],
  85,
  3,
  10900,
);
const DKC1 = item(
  'DK-C1',
  'DockPro USB-C Dock',
  'Docks',
  [
    [1, 7900],
    [10, 7500],
    [50, 7200],
  ],
  40,
  3,
  8900,
);
const ELT2 = item(
  'EL-T2',
  'ErgoLite Task Chair',
  'Chairs',
  [
    [1, 6600],
    [10, 6200],
    [50, 5900],
  ],
  12,
  10,
  7400,
);
const HS200 = item('HS-H200', 'ClearTalk H200 Headset', 'Headsets', [[1, 3450]], 60, 5, 3900);

const need = (category, quantity, maxUnitPrice = null) => ({
  category,
  keywords: [category.toLowerCase()],
  specs: [],
  quantity,
  maxUnitPrice: maxUnitPrice === null ? null : p(maxUnitPrice),
});

/** Runs plan + compose with the first candidate of each need picked. */
function compose(needs, candidateLists, budget, extra = {}) {
  const plans = needs.map((n, i) => planNeed(n, candidateLists[i]));
  const picks = new Map();
  plans.forEach((plan, i) => {
    if (plan.kind === 'CHOOSE') picks.set(i, { item: plan.candidates[0], reason: 'fits' });
  });
  const answer = composeRecommendation({ needs, plans, picks, budget, today: TODAY, ...extra });
  assistantResponseSchema.parse({ sessionId: 'unit-test', ...answer });
  return answer;
}

describe('AI-A compose: Pune request (scenario 13)', () => {
  const answer = compose(
    [need('Laptops', 20), need('Monitors', 20), need('Docks', 20), need('Chairs', 20)],
    [[VL14], [CV24], [DKC1], [ELT2]],
    {
      amount: p(1600000),
      source: 'STATED',
      costCenter: { code: 'CC-PUN-IT', remaining: p(1850000) },
    },
    { requiredBy: new Date('2026-12-16T00:00:00.000Z'), location: 'Pune office' },
  );

  it('4 items, subtotal 15,06,000, within budget, 94,000 under', () => {
    expect(answer.recommendations.map((r) => [r.sku, r.unitPrice, r.lineTotal])).toEqual([
      ['VL-14', 52700, 1054000],
      ['CV-24', 8900, 178000],
      ['DK-C1', 7500, 150000],
      ['EL-T2', 6200, 124000],
    ]);
    expect(answer).toMatchObject({
      quantity: 20,
      budget: 1600000,
      budgetSource: 'STATED',
      orderSubtotal: 1506000,
      withinBudget: true,
      budgetDifference: 94000,
      unmatched: [],
      clarifyingQuestion: null,
      fallback: false,
    });
  });

  it('chairs: 12 ship now, 8 later on 5 Dec 2026', () => {
    const chairs = answer.recommendations.find((r) => r.sku === 'EL-T2');
    expect(chairs).toMatchObject({
      availability: 'LOW_STOCK',
      leadTimeDays: 10,
      split: { now: 12, later: 8, laterDate: '2026-12-05' },
    });
    expect(answer.warnings).toContain(
      'Only 12 in stock for ErgoLite Task Chair (EL-T2): 12 ship now, 8 in about 10 days (by 5 Dec 2026).',
    );
    expect(answer.recommendations.find((r) => r.sku === 'VL-14').split).toBeUndefined();
  });

  it('restates the requirement in code', () => {
    expect(answer.interpretedRequirement).toBe(
      '20 each: laptops, monitors, docks, chairs; budget INR 16,00,000 before GST; needed by 16 Dec 2026; deliver to Pune office',
    );
  });
});

describe('AI-A price limits', () => {
  it('headsets under 3,000: none; HS-H200 at 3,450 is 450 above (scenario 14)', () => {
    const answer = compose([need('Headsets', 20, 3000)], [[HS200]], {
      amount: p(1850000),
      source: 'COST_CENTER',
      costCenter: { code: 'CC-PUN-IT', remaining: p(1850000) },
    });
    expect(answer.recommendations).toEqual([]);
    expect(answer.orderSubtotal).toBe(0);
    expect(answer.unmatched).toEqual([
      expect.objectContaining({
        need: 'headsets',
        quantity: 20,
        maxUnitPrice: 3000,
        closest: {
          sku: 'HS-H200',
          productName: 'ClearTalk H200 Headset',
          unitPrice: 3450,
          aboveLimitBy: 450,
        },
        quoteRequest: { approver: 'Procurement manager' },
      }),
    ]);
    expect(answer.unmatched[0].message).toContain('INR 450 above the limit');
    expect(answer.interpretedRequirement).toContain(
      'no budget given, so using the INR 18,50,000 left in CC-PUN-IT',
    );
  });

  it('50 laptops at max 50,000: kept at 50,500 and flagged 500 above, never silently accepted', () => {
    const answer = compose([need('Laptops', 50, 50000)], [[VL14]], {
      amount: null,
      source: 'NONE',
      costCenter: null,
    });
    expect(answer.recommendations[0]).toMatchObject({
      sku: 'VL-14',
      unitPrice: 50500,
      lineTotal: 2525000,
      maxUnitPrice: 50000,
      aboveLimitBy: 500,
    });
    expect(answer.warnings.some((w) => w.includes('INR 500 above your limit'))).toBe(true);
    expect(answer).toMatchObject({ withinBudget: null, budgetDifference: null });
  });

  it('only items within the limit are offered to the model when some fit', () => {
    const cheap = item('HS-B100', 'Basic Headset', 'Headsets', [[1, 1200]], 50, 2, 1500);
    const plan = planNeed(need('Headsets', 20, 3000), [HS200, cheap]);
    expect(plan.kind).toBe('CHOOSE');
    expect(plan.candidates.map((c) => c.sku)).toEqual(['HS-B100']);
  });

  it('nothing on contract -> unmatched with a quote-request offer', () => {
    const answer = compose([need('Projectors', 2)], [[]], {
      amount: null,
      source: 'NONE',
      costCenter: null,
    });
    expect(answer.unmatched[0]).toMatchObject({ need: 'projectors', closest: null });
    expect(answer.recommendations).toEqual([]);
  });
});

describe('AI-A budget', () => {
  it('over budget: withinBudget false, negative difference, suggestion', () => {
    const answer = compose([need('Laptops', 40)], [[VL14]], {
      amount: p(1850000),
      source: 'COST_CENTER',
      costCenter: { code: 'CC-PUN-IT', remaining: p(1850000) },
    });
    expect(answer).toMatchObject({
      orderSubtotal: 2108000,
      withinBudget: false,
      budgetDifference: -258000,
    });
    expect(
      answer.warnings.some((w) => w.includes('Try fewer units or a cheaper contract item')),
    ).toBe(true);
  });

  it('stated budget fits but the cost center does not: warns that submit would be blocked', () => {
    const answer = compose([need('Laptops', 20)], [[VL14]], {
      amount: p(1600000),
      source: 'STATED',
      costCenter: { code: 'CC-PUN-IT', remaining: p(344000) },
    });
    expect(answer.withinBudget).toBe(true);
    expect(answer.warnings.some((w) => w.includes('left in CC-PUN-IT'))).toBe(true);
  });

  it('two needs on the same SKU become one line', () => {
    const answer = compose([need('Laptops', 6), need('Laptops', 4)], [[VL14], [VL14]], {
      amount: null,
      source: 'NONE',
      costCenter: null,
    });
    expect(answer.recommendations).toHaveLength(1);
    expect(answer.recommendations[0]).toMatchObject({ quantity: 10, unitPrice: 52700 });
  });
});

describe('AI-A clarifying question (scenario 15)', () => {
  it('asks for the quantity in the item unit', () => {
    expect(
      clarifyingQuestion({ needs: [need('Paper', null)], units: ['box'], location: 'Pune office' }),
    ).toBe('How many boxes of paper does the Pune office need?');
  });
  it('plain items, no location, several needs', () => {
    expect(
      clarifyingQuestion({
        needs: [need('Laptops', null), need('Chairs', null)],
        units: ['each', 'each'],
        location: null,
      }),
    ).toBe('How many laptops and chairs do you need?');
  });
  it('a bare city becomes "<city> office"', () => {
    expect(
      clarifyingQuestion({ needs: [need('Paper', null)], units: ['box'], location: 'Pune' }),
    ).toBe('How many boxes of paper does the Pune office need?');
  });
});

describe('AI-A number grounding', () => {
  it('reads Indian amounts and words', () => {
    const n = numbersInText(
      '20 seats, budget 16 lakh (INR 16,00,000), under ₹3,000 each, 2.5k, a dozen',
    );
    for (const v of [20, 1600000, 3000, 2500, 12, 1]) expect(n.has(v)).toBe(true);
  });

  it('drops numbers the buyer never wrote', () => {
    const extract = {
      needs: [
        { category: 'Laptops', keywords: ['laptop'], quantity: 20, maxUnitPrice: 45000, specs: [] },
        { category: 'Paper', keywords: ['paper'], quantity: 30, maxUnitPrice: null, specs: [] },
      ],
      budget: 1600000,
      requiredBy: null,
      location: null,
      missing: [],
    };
    const { extract: out, dropped } = groundExtract(extract, [
      '20 laptops and some paper, budget 16 lakh',
    ]);
    expect(out.needs[0]).toMatchObject({ quantity: 20, maxUnitPrice: null });
    expect(out.needs[1].quantity).toBeNull();
    expect(out.budget).toBe(1600000);
    expect(dropped).toEqual(['maxUnitPrice:0', 'quantity:1']);
  });

  it('uses earlier messages of the session too', () => {
    const extract = {
      needs: [
        { category: 'Paper', keywords: ['paper'], quantity: 25, maxUnitPrice: null, specs: [] },
      ],
      budget: null,
      requiredBy: null,
      location: null,
      missing: [],
    };
    expect(
      groundExtract(extract, ['Order paper for Pune', '25 boxes']).extract.needs[0].quantity,
    ).toBe(25);
  });

  it('rejects zero, fractions and absurd quantities', () => {
    const extract = (quantity) => ({
      needs: [{ category: 'Paper', keywords: [], quantity, maxUnitPrice: null, specs: [] }],
      budget: null,
      requiredBy: null,
      location: null,
      missing: [],
    });
    for (const q of [0, 2.5, 50000]) {
      expect(groundExtract(extract(q), ['0 2.5 50000']).extract.needs[0].quantity).toBeNull();
    }
  });
});

describe('AI-A helpers', () => {
  it('rupee amounts to paise without float drift', () => {
    expect(rupeeAmountToPaise(1600000)).toBe(160000000n);
    expect(rupeeAmountToPaise(2999.5)).toBe(299950n);
    expect(rupeeAmountToPaise(null)).toBeNull();
    expect(rupeeAmountToPaise(-5)).toBeNull();
  });

  it('safe tsquery and fallback keywords', () => {
    expect(toTsQuery(['Laptop', "dock'); DROP TABLE x;--"])).toBe(
      'laptop:* | dock:* | drop:* | table:*',
    );
    expect(keywordsFromText('We need 20 laptops for the Pune office, budget 16 lakh')).toEqual([
      'laptops',
      'pune',
    ]);
  });

  it('fallback results are priced by code at the quantity', () => {
    expect(toCatalogResults([VL14], 50)[0]).toMatchObject({
      sku: 'VL-14',
      unitPrice: 50500,
      quantity: 50,
    });
  });
});
