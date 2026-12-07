// Three-way match (pure): invoice vs purchase order vs goods received. Money is BigInt paise.
//
// Per invoice line:
//   1. Price: invoice price above the PO price by more than the tolerance (+1%) -> hold,
//      unless the Finance controller has accepted the variance.
//   2. Quantity: invoiced quantity above the good units received (received - damaged) that
//      earlier invoices have not already billed -> hold.
// No hold: MATCHED, or MATCHED_PARTIAL when one of the invoice's PO lines still has a backorder.
import { divRound, formatINR } from '../../utils/money.js';

/** Price variance in basis points, rounded: 7,650 vs 7,500 -> 200 (+2.00%). */
export function priceVarianceBp(invoicePrice, poPrice) {
  return Number(divRound((invoicePrice - poPrice) * 10000n, poPrice));
}

/** 200 -> "+2.0%", -50 -> "-0.5%", 0 -> "0.0%". */
export function formatVariance(bp) {
  const sign = bp > 0 ? '+' : bp < 0 ? '-' : '';
  const tenths = Math.round(Math.abs(bp) / 10);
  return `${sign}${Math.trunc(tenths / 10)}.${tenths % 10}%`;
}

/** 100 -> "1%", 150 -> "1.5%". */
const formatTolerance = (bp) => (bp % 100 === 0 ? `${bp / 100}%` : `${(bp / 100).toFixed(1)}%`);

/**
 * @param lines [{ sku, quantity, unitPrice, poUnitPrice, qtyOrdered, qtyReceived, qtyDamaged, invoicedBefore }]
 *              invoicedBefore = units of that PO line billed on earlier invoices
 * @param toleranceBp      allowed price increase (100 = 1%)
 * @param varianceAccepted the Finance controller accepted the price variance
 * @returns { status, holdReason, varianceBp, lines: [...per-line checks] }
 */
export function matchInvoice({ lines, toleranceBp, varianceAccepted = false }) {
  const reasons = [];
  const checked = lines.map((l) => {
    const varianceBp = priceVarianceBp(l.unitPrice, l.poUnitPrice);
    // Exact integer comparison: invoice <= PO x (1 + tolerance).
    const withinTolerance = l.unitPrice * 10000n <= l.poUnitPrice * BigInt(10000 + toleranceBp);
    const priceOk = withinTolerance || varianceAccepted;
    const goodReceived = l.qtyReceived - l.qtyDamaged;
    const available = Math.max(goodReceived - l.invoicedBefore, 0);
    const qtyOk = l.quantity <= available;
    const backorder = l.qtyOrdered - l.qtyReceived;

    if (!priceOk) {
      reasons.push(
        `${l.sku} billed at ${formatINR(l.unitPrice)} against ${formatINR(l.poUnitPrice)} on the PO (${formatVariance(varianceBp)}), above the ${formatTolerance(toleranceBp)} tolerance.`,
      );
    }
    if (!qtyOk) {
      reasons.push(
        l.invoicedBefore > 0
          ? `${l.sku} invoiced for ${l.quantity}, but only ${available} of the ${goodReceived} good units received are not yet invoiced.`
          : `${l.sku} invoiced for ${l.quantity}, but only ${goodReceived} good units have been received.`,
      );
    }
    return {
      sku: l.sku,
      quantity: l.quantity,
      qtyOrdered: l.qtyOrdered,
      qtyReceived: l.qtyReceived,
      goodReceived,
      backorder,
      unitPrice: l.unitPrice,
      poUnitPrice: l.poUnitPrice,
      varianceBp,
      withinTolerance,
      priceOk,
      qtyOk,
    };
  });

  const status =
    reasons.length > 0
      ? 'ON_HOLD'
      : checked.some((l) => l.backorder > 0)
        ? 'MATCHED_PARTIAL'
        : 'MATCHED';
  const varianceBp = checked.reduce((max, l) => (l.varianceBp > max ? l.varianceBp : max), 0);
  return {
    status,
    holdReason: reasons.length ? reasons.join(' ') : null,
    varianceBp,
    lines: checked,
  };
}
