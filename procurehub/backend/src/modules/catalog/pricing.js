// Contract pricing rules (pure, no database). Money is BigInt paise.
//
// A tier is { minQty, unitPrice }. The price for a quantity is the tier with the highest
// minQty that is not above the quantity. No matching tier means the line is off-contract
// and uses the list price.
import { lineTotal, sumPaise, withGst } from '../../utils/money.js';

/** Tiers sorted by minQty, each with maxQty (next tier's minQty - 1, or null for the last). */
export function tierRanges(tiers) {
  const sorted = [...tiers].sort((a, b) => a.minQty - b.minQty);
  return sorted.map((t, i) => ({
    minQty: t.minQty,
    maxQty: i + 1 < sorted.length ? sorted[i + 1].minQty - 1 : null,
    unitPrice: t.unitPrice,
  }));
}

/** The tier that applies to a quantity, or null. */
export function tierPrice(tiers, quantity) {
  let applied = null;
  for (const tier of tiers) {
    if (tier.minQty <= quantity && (!applied || tier.minQty > applied.minQty)) applied = tier;
  }
  return applied;
}

/**
 * Prices one line.
 * @param {{ tiers?: {minQty:number, unitPrice:bigint}[], listPrice: bigint, quantity: number }} line
 */
export function priceLine({ tiers = [], listPrice, quantity }) {
  if (!Number.isSafeInteger(quantity) || quantity < 1) {
    throw new RangeError('quantity must be a positive whole number');
  }
  const applied = tierPrice(tiers, quantity);
  const unitPrice = applied ? applied.unitPrice : listPrice;
  return {
    quantity,
    unitPrice,
    lineTotal: lineTotal(unitPrice, quantity),
    listUnitPrice: listPrice,
    listLineTotal: lineTotal(listPrice, quantity),
    onContract: applied !== null,
    appliedMinQty: applied?.minQty ?? null,
    tiers: tierRanges(tiers).map((r) => ({ ...r, applied: r.minQty === applied?.minQty })),
  };
}

/**
 * Prices several lines and adds subtotal, GST (18% from config), total and savings vs list.
 * Extra fields on each input line (sku, name, ...) are kept.
 */
export function priceOrder(lines) {
  const priced = lines.map((line) => ({ ...line, ...priceLine(line) }));
  const subtotal = sumPaise(priced.map((l) => l.lineTotal));
  const listSubtotal = sumPaise(priced.map((l) => l.listLineTotal));
  return {
    lines: priced,
    ...withGst(subtotal),
    listSubtotal,
    savings: listSubtotal - subtotal,
    hasOffContract: priced.some((l) => !l.onContract),
  };
}
