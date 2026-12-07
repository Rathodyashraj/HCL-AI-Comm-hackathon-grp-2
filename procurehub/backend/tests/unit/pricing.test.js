import { describe, it, expect } from 'vitest';
import { priceLine, priceOrder, tierPrice, tierRanges } from '../../src/modules/catalog/pricing.js';
import { availability, stockStatus } from '../../src/modules/catalog/stock.js';
import { formatINR, paiseToRupees, rupeesToPaise } from '../../src/utils/money.js';

const inr = rupeesToPaise;
const tiers = (...pairs) => pairs.map(([minQty, rupees]) => ({ minQty, unitPrice: inr(rupees) }));

// Meridian contract tiers from the brief.
const VL14 = { tiers: tiers([1, 54900], [10, 52700], [50, 50500]), listPrice: inr(62000) };
const CV24 = { tiers: tiers([1, 9400], [10, 8900], [50, 8500]), listPrice: inr(10900) };
const DKC1 = { tiers: tiers([1, 7900], [10, 7500], [50, 7200]), listPrice: inr(8900) };
const ELT2 = { tiers: tiers([1, 6600], [10, 6200], [50, 5900]), listPrice: inr(7400) };

describe('tier pricing', () => {
  it('20 of VL-14 / CV-24 / DK-C1 / EL-T2 use the 10-49 tier: 52,700 / 8,900 / 7,500 / 6,200', () => {
    expect(
      [VL14, CV24, DKC1, ELT2].map((i) => priceLine({ ...i, quantity: 20 }).unitPrice),
    ).toEqual([inr(52700), inr(8900), inr(7500), inr(6200)]);
  });

  it('50 laptops cost INR 50,500 each', () => {
    const line = priceLine({ ...VL14, quantity: 50 });
    expect(line.unitPrice).toBe(inr(50500));
    expect(line.lineTotal).toBe(inr(2525000));
    expect(line.appliedMinQty).toBe(50);
  });

  it('uses the tier boundaries exactly (9 -> 1-9 tier, 10 -> 10-49 tier, 49 -> 10-49)', () => {
    expect(tierPrice(VL14.tiers, 9).minQty).toBe(1);
    expect(tierPrice(VL14.tiers, 10).minQty).toBe(10);
    expect(tierPrice(VL14.tiers, 49).minQty).toBe(10);
  });

  it('marks the applied tier and gives each tier its range', () => {
    expect(priceLine({ ...VL14, quantity: 20 }).tiers).toEqual([
      { minQty: 1, maxQty: 9, unitPrice: inr(54900), applied: false },
      { minQty: 10, maxQty: 49, unitPrice: inr(52700), applied: true },
      { minQty: 50, maxQty: null, unitPrice: inr(50500), applied: false },
    ]);
    expect(tierRanges(tiers([50, 1050], [1, 1120]))).toEqual([
      { minQty: 1, maxQty: 49, unitPrice: inr(1120) },
      { minQty: 50, maxQty: null, unitPrice: inr(1050) },
    ]);
  });

  it('an item without contract tiers is off-contract at list price', () => {
    const line = priceLine({ tiers: [], listPrice: inr(10900), quantity: 3 });
    expect(line).toMatchObject({ unitPrice: inr(10900), lineTotal: inr(32700), onContract: false });
  });

  it('rejects a quantity below 1 or not whole', () => {
    expect(() => priceLine({ ...VL14, quantity: 0 })).toThrow(RangeError);
    expect(() => priceLine({ ...VL14, quantity: 1.5 })).toThrow(RangeError);
  });
});

describe('order totals', () => {
  const order = priceOrder([VL14, CV24, DKC1, ELT2].map((i) => ({ ...i, quantity: 20 })));

  it('20 of each = INR 15,06,000; GST 2,71,080; total 17,77,080', () => {
    expect(order.subtotal).toBe(inr(1506000));
    expect(order.gst).toBe(inr(271080));
    expect(order.total).toBe(inr(1777080));
    expect(order.hasOffContract).toBe(false);
  });

  it('reports savings against list prices', () => {
    // List: 20 x (62,000 + 10,900 + 8,900 + 7,400) = 17,84,000
    expect(order.listSubtotal).toBe(inr(1784000));
    expect(order.savings).toBe(inr(278000));
  });

  it('flags an order that has an off-contract line', () => {
    const mixed = priceOrder([
      { ...VL14, quantity: 1 },
      { tiers: [], listPrice: inr(500), quantity: 1 },
    ]);
    expect(mixed.hasOffContract).toBe(true);
  });
});

describe('stock', () => {
  it('IN_STOCK at 20 or more, LOW_STOCK 1 to 19, OUT_OF_STOCK at 0', () => {
    expect(stockStatus(120)).toBe('IN_STOCK');
    expect(stockStatus(20)).toBe('IN_STOCK');
    expect(stockStatus(19)).toBe('LOW_STOCK');
    expect(stockStatus(12)).toBe('LOW_STOCK');
    expect(stockStatus(1)).toBe('LOW_STOCK');
    expect(stockStatus(0)).toBe('OUT_OF_STOCK');
  });

  it('20 chairs with 12 in stock: 12 now, 8 short', () => {
    expect(availability(12, 20)).toEqual({ availableNow: 12, shortBy: 8 });
    expect(availability(120, 20)).toEqual({ availableNow: 20, shortBy: 0 });
    expect(availability(0, 5)).toEqual({ availableNow: 0, shortBy: 5 });
  });
});

describe('money formatting', () => {
  it('formats INR with Indian grouping', () => {
    expect(formatINR(inr(1506000))).toBe('INR 15,06,000');
    expect(formatINR(inr(2108000))).toBe('INR 21,08,000');
    expect(formatINR(inr(500))).toBe('INR 500');
    expect(formatINR(123456789n)).toBe('INR 12,34,567.89');
    expect(formatINR(-inr(94000))).toBe('-INR 94,000');
  });

  it('converts paise to an exact rupee string', () => {
    expect(paiseToRupees(5270000n)).toBe('52700.00');
    expect(paiseToRupees(5n)).toBe('0.05');
  });
});
