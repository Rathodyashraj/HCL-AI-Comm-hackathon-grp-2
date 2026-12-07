import { describe, it, expect } from 'vitest';
import {
  divRound,
  gstOn,
  lineTotal,
  rupeesToPaise,
  sumPaise,
  withGst,
} from '../../src/utils/money.js';

describe('money utils (paise)', () => {
  it('converts whole rupees to paise', () => {
    expect(rupeesToPaise(52700)).toBe(5270000n);
    expect(() => rupeesToPaise(1.5)).toThrow();
  });

  it('gives the brief totals for 20 of each Pune item', () => {
    const subtotal = sumPaise([
      lineTotal(rupeesToPaise(52700), 20),
      lineTotal(rupeesToPaise(8900), 20),
      lineTotal(rupeesToPaise(7500), 20),
      lineTotal(rupeesToPaise(6200), 20),
    ]);
    expect(withGst(subtotal)).toEqual({
      subtotal: rupeesToPaise(1506000),
      gst: rupeesToPaise(271080),
      total: rupeesToPaise(1777080),
    });
  });

  it('rounds GST half-up to the paisa', () => {
    expect(gstOn(3n)).toBe(1n); // 0.54 paise -> 1
    expect(gstOn(2n)).toBe(0n); // 0.36 paise -> 0
    expect(divRound(5n, 2n)).toBe(3n);
    expect(divRound(-5n, 2n)).toBe(-3n);
  });
});
