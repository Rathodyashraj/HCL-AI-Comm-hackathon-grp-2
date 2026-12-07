// All money is BigInt paise (INR x 100). No floating point anywhere.
import { business } from '../config/business.js';

/** Whole rupees (integer) -> paise. rupeesToPaise(52700) === 5270000n */
export function rupeesToPaise(rupees) {
  if (typeof rupees === 'bigint') return rupees * 100n;
  if (!Number.isSafeInteger(rupees)) throw new TypeError(`Expected whole rupees, got ${rupees}`);
  return BigInt(rupees) * 100n;
}

/** Integer division rounded half away from zero (half-up for positive amounts). */
export function divRound(numerator, denominator) {
  if (denominator <= 0n) throw new RangeError('denominator must be positive');
  const sign = numerator < 0n ? -1n : 1n;
  const n = numerator * sign;
  return sign * ((n * 2n + denominator) / (2n * denominator));
}

/** unit price x quantity */
export function lineTotal(unitPricePaise, quantity) {
  if (!Number.isSafeInteger(quantity) || quantity < 0) throw new TypeError('Invalid quantity');
  return unitPricePaise * BigInt(quantity);
}

export function sumPaise(values) {
  return values.reduce((acc, v) => acc + v, 0n);
}

/** GST on a subtotal, rounded to the paisa. Default rate from config (18%). */
export function gstOn(subtotalPaise, rateBp = business.gstRateBp) {
  return divRound(subtotalPaise * BigInt(rateBp), 10000n);
}

/** { subtotal, gst, total } for a subtotal in paise. */
export function withGst(subtotalPaise, rateBp = business.gstRateBp) {
  const gst = gstOn(subtotalPaise, rateBp);
  return { subtotal: subtotalPaise, gst, total: subtotalPaise + gst };
}
