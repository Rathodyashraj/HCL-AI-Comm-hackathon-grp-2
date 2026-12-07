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

/** BigInt paise -> JS number of paise for JSON responses (safe up to INR 90 trillion). */
export function paiseToNumber(paise) {
  const n = Number(paise);
  if (!Number.isSafeInteger(n)) throw new RangeError(`Amount out of range: ${paise}`);
  return n;
}

/** BigInt paise -> exact rupee string with 2 decimals: 5270000n -> "52700.00". */
export function paiseToRupees(paise) {
  const sign = paise < 0n ? '-' : '';
  const abs = paise < 0n ? -paise : paise;
  return `${sign}${abs / 100n}.${String(abs % 100n).padStart(2, '0')}`;
}

/** Indian digit grouping for a string of digits: "1506000" -> "15,06,000". */
function groupIndian(digits) {
  if (digits.length <= 3) return digits;
  const head = digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${head},${digits.slice(-3)}`;
}

/** Text for messages: 210800000n -> "INR 21,08,000"; paise shown only when non-zero. */
export function formatINR(paise) {
  const sign = paise < 0n ? '-' : '';
  const abs = paise < 0n ? -paise : paise;
  const rest = abs % 100n;
  const decimals = rest === 0n ? '' : `.${String(rest).padStart(2, '0')}`;
  return `${sign}INR ${groupIndian(String(abs / 100n))}${decimals}`;
}
