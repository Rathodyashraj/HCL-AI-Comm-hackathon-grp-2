import { describe, it, expect } from 'vitest';
import {
  formatVariance,
  matchInvoice,
  priceVarianceBp,
} from '../../src/modules/invoices/threeWayMatch.js';
import { invoiceTiles } from '../../src/modules/invoices/summary.js';
import { rupeesToPaise } from '../../src/utils/money.js';

const inr = rupeesToPaise;
const TOLERANCE = 100; // 1%

// PO-MI-26-00794 after GRN-26-0211 and GRN-26-0219.
const line = (sku, quantity, price, poPrice, ordered, received, extra = {}) => ({
  sku,
  quantity,
  unitPrice: inr(price),
  poUnitPrice: inr(poPrice),
  qtyOrdered: ordered,
  qtyReceived: received,
  qtyDamaged: 0,
  invoicedBefore: 0,
  ...extra,
});

describe('three-way match: the brief invoices', () => {
  it('INV-26-7731 (20 laptops + 20 monitors, PO prices, all received) is MATCHED', () => {
    const r = matchInvoice({
      toleranceBp: TOLERANCE,
      lines: [line('VL-14', 20, 52700, 52700, 20, 20), line('CV-24', 20, 8900, 8900, 20, 20)],
    });
    expect(r).toMatchObject({ status: 'MATCHED', holdReason: null, varianceBp: 0 });
  });

  it('INV-26-7742 (docks at 7,650 vs 7,500) is ON HOLD at +2.0%', () => {
    const r = matchInvoice({
      toleranceBp: TOLERANCE,
      lines: [line('DK-C1', 20, 7650, 7500, 20, 20)],
    });
    expect(r.status).toBe('ON_HOLD');
    expect(r.varianceBp).toBe(200);
    expect(formatVariance(r.varianceBp)).toBe('+2.0%');
    expect(r.holdReason).toBe(
      'DK-C1 billed at INR 7,650 against INR 7,500 on the PO (+2.0%), above the 1% tolerance.',
    );
  });

  it('INV-26-7758 (12 chairs, 8 still backordered) is MATCHED_PARTIAL', () => {
    const r = matchInvoice({
      toleranceBp: TOLERANCE,
      lines: [line('EL-T2', 12, 6200, 6200, 20, 12)],
    });
    expect(r).toMatchObject({ status: 'MATCHED_PARTIAL', holdReason: null });
    expect(r.lines[0]).toMatchObject({ backorder: 8, goodReceived: 12, qtyOk: true });
  });
});

describe('three-way match: rules', () => {
  it('allows up to exactly +1%, holds above it', () => {
    const at = matchInvoice({ toleranceBp: TOLERANCE, lines: [line('X', 1, 10100, 10000, 1, 1)] });
    expect(at.status).toBe('MATCHED');
    const over = matchInvoice({
      toleranceBp: TOLERANCE,
      lines: [{ ...line('X', 1, 10100, 10000, 1, 1), unitPrice: inr(10100) + 1n }],
    });
    expect(over.status).toBe('ON_HOLD');
  });

  it('a price below the PO is fine', () => {
    const r = matchInvoice({ toleranceBp: TOLERANCE, lines: [line('X', 1, 9000, 10000, 1, 1)] });
    expect(r.status).toBe('MATCHED');
    expect(formatVariance(r.lines[0].varianceBp)).toBe('-10.0%');
  });

  it('holds when more is invoiced than good units received (damaged do not count)', () => {
    const r = matchInvoice({
      toleranceBp: TOLERANCE,
      lines: [line('EL-T2', 12, 6200, 6200, 20, 12, { qtyDamaged: 2 })],
    });
    expect(r.status).toBe('ON_HOLD');
    expect(r.holdReason).toBe('EL-T2 invoiced for 12, but only 10 good units have been received.');
  });

  it('counts units already billed on earlier invoices', () => {
    const r = matchInvoice({
      toleranceBp: TOLERANCE,
      lines: [line('CV-24', 20, 8900, 8900, 20, 20, { invoicedBefore: 20 })],
    });
    expect(r.status).toBe('ON_HOLD');
    expect(r.holdReason).toBe(
      'CV-24 invoiced for 20, but only 0 of the 20 good units received are not yet invoiced.',
    );
  });

  it('an accepted variance no longer holds the invoice', () => {
    const r = matchInvoice({
      toleranceBp: TOLERANCE,
      varianceAccepted: true,
      lines: [line('DK-C1', 20, 7650, 7500, 20, 20)],
    });
    expect(r).toMatchObject({ status: 'MATCHED', varianceBp: 200 });
  });

  it('rounds the variance to basis points', () => {
    expect(priceVarianceBp(inr(7650), inr(7500))).toBe(200);
    expect(priceVarianceBp(inr(100), inr(300))).toBe(-6667);
    expect(formatVariance(0)).toBe('0.0%');
    expect(formatVariance(149)).toBe('+1.5%');
  });
});

describe('invoice summary tiles', () => {
  const d = (iso) => new Date(`${iso}T00:00:00Z`);
  const invoices = [
    { status: 'MATCHED', amount: inr(1453760), dueDate: d('2026-12-23') },
    { status: 'ON_HOLD', amount: inr(180540), dueDate: d('2026-12-24') },
    { status: 'MATCHED_PARTIAL', amount: inr(87792), dueDate: d('2026-12-25') },
  ];

  it('open 17,22,092; ready to pay 15,41,552; on hold 1,80,540; next due 23 Dec 2026', () => {
    const t = invoiceTiles(invoices);
    expect(t.open).toBe(inr(1722092));
    expect(t.readyToPay).toBe(inr(1541552));
    expect(t.onHold).toBe(inr(180540));
    expect(t.nextDue.toISOString().slice(0, 10)).toBe('2026-12-23');
    expect(t.counts).toEqual({ open: 3, readyToPay: 2, onHold: 1 });
  });

  it('released invoices leave the tiles', () => {
    const t = invoiceTiles([{ ...invoices[0], status: 'RELEASED' }, invoices[1]]);
    expect(t.open).toBe(inr(180540));
    expect(t.nextDue.toISOString().slice(0, 10)).toBe('2026-12-24');
  });
});
