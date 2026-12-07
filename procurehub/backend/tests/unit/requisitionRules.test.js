import { describe, it, expect } from 'vitest';
import { approvalRoute } from '../../src/modules/requisitions/approvalRoute.js';
import { budgetExceededMessage, checkBudget } from '../../src/modules/requisitions/budget.js';
import { splitDelivery } from '../../src/modules/requisitions/splitDelivery.js';
import { isSameOrder, linesKey } from '../../src/modules/requisitions/duplicates.js';
import { formatDocumentNumber } from '../../src/utils/numbering.js';
import { rupeesToPaise } from '../../src/utils/money.js';

const inr = rupeesToPaise;

// Matrix 2026.2, as seeded.
const RULES = [
  { version: '2026.2', minValue: 0n, maxValue: inr(50000), approverTitles: [], autoApprove: true },
  {
    version: '2026.2',
    minValue: inr(50000) + 1n,
    maxValue: inr(500000),
    approverTitles: ['DEPT_HEAD'],
    autoApprove: false,
  },
  {
    version: '2026.2',
    minValue: inr(500000) + 1n,
    maxValue: inr(2500000),
    approverTitles: ['DEPT_HEAD', 'FINANCE_CONTROLLER'],
    autoApprove: false,
  },
  {
    version: '2026.2',
    minValue: inr(2500000) + 1n,
    maxValue: null,
    approverTitles: ['DEPT_HEAD', 'FINANCE_CONTROLLER', 'CFO'],
    autoApprove: false,
  },
];

const route = (subtotal, { hasOffContract = false, withinBudget = true } = {}) =>
  approvalRoute({
    rules: RULES,
    subtotal,
    hasOffContract,
    withinBudget,
    offContractTitle: 'PROCUREMENT_MANAGER',
  });

describe('approval route (matrix 2026.2)', () => {
  it('INR 15,06,000 needs the Department head, then the Finance controller', () => {
    expect(route(inr(1506000))).toEqual({
      version: '2026.2',
      autoApprove: false,
      steps: ['DEPT_HEAD', 'FINANCE_CONTROLLER'],
    });
  });

  it('INR 26,400 all on contract is auto-approved', () => {
    expect(route(inr(26400))).toMatchObject({ autoApprove: true, steps: [] });
  });

  it('INR 30,00,000 needs three steps', () => {
    expect(route(inr(3000000)).steps).toEqual(['DEPT_HEAD', 'FINANCE_CONTROLLER', 'CFO']);
  });

  it('an off-contract line adds the Procurement manager, whatever the value', () => {
    expect(route(inr(26400), { hasOffContract: true })).toMatchObject({
      autoApprove: false,
      steps: ['PROCUREMENT_MANAGER'],
    });
    expect(route(inr(1506000), { hasOffContract: true }).steps).toEqual([
      'PROCUREMENT_MANAGER',
      'DEPT_HEAD',
      'FINANCE_CONTROLLER',
    ]);
  });

  it('uses the band edges exactly', () => {
    expect(route(inr(50000)).autoApprove).toBe(true);
    expect(route(inr(50000) + 1n).steps).toEqual(['DEPT_HEAD']);
    expect(route(inr(500000)).steps).toEqual(['DEPT_HEAD']);
    expect(route(inr(500000) + 1n).steps).toEqual(['DEPT_HEAD', 'FINANCE_CONTROLLER']);
    expect(route(inr(2500000)).steps).toHaveLength(2);
    expect(route(inr(2500000) + 1n).steps).toHaveLength(3);
  });

  it('never auto-approves an order over budget', () => {
    expect(route(inr(26400), { withinBudget: false }).autoApprove).toBe(false);
  });
});

describe('budget check', () => {
  const cc = { annualBudget: inr(5000000), spent: inr(3150000) }; // CC-PUN-IT

  it('CC-PUN-IT: 18,50,000 before, 3,44,000 after the 15,06,000 order', () => {
    expect(checkBudget({ ...cc, amount: inr(1506000) })).toEqual({
      remaining: inr(1850000),
      after: inr(344000),
      withinBudget: true,
    });
  });

  it('40 laptops (21,08,000) are blocked, with the brief message', () => {
    const result = checkBudget({ ...cc, amount: inr(2108000) });
    expect(result.withinBudget).toBe(false);
    expect(result.after).toBe(-inr(258000));
    expect(
      budgetExceededMessage({
        amount: inr(2108000),
        remaining: result.remaining,
        costCenterCode: 'CC-PUN-IT',
      }),
    ).toBe(
      'This order (INR 21,08,000) exceeds the remaining budget of INR 18,50,000 for CC-PUN-IT.',
    );
  });

  it('an order exactly equal to the remaining budget is allowed', () => {
    expect(checkBudget({ ...cc, amount: inr(1850000) }).withinBudget).toBe(true);
  });
});

describe('split delivery', () => {
  const today = new Date('2026-11-25T00:00:00Z');

  it('20 chairs with 12 in stock: 12 now, 8 on 5 Dec (10-day lead time)', () => {
    const s = splitDelivery({
      quantity: 20,
      stock: 12,
      leadTimeDays: 10,
      today,
      requiredBy: new Date('2026-12-16T00:00:00Z'),
    });
    expect(s).toMatchObject({ shipNowQty: 12, shipLaterQty: 8, lateForRequiredBy: false });
    expect(s.laterDate.toISOString().slice(0, 10)).toBe('2026-12-05');
  });

  it('warns when the later part arrives after the required-by date', () => {
    const s = splitDelivery({
      quantity: 20,
      stock: 12,
      leadTimeDays: 10,
      today,
      requiredBy: new Date('2026-12-01T00:00:00Z'),
    });
    expect(s.lateForRequiredBy).toBe(true);
  });

  it('no split when there is enough stock', () => {
    expect(splitDelivery({ quantity: 20, stock: 120, leadTimeDays: 3, today })).toEqual({
      shipNowQty: 20,
      shipLaterQty: 0,
      laterDate: null,
      lateForRequiredBy: false,
    });
  });
});

describe('duplicate orders', () => {
  const po = {
    deliveryLocation: 'Meridian Hyderabad office, Plot 14, IDA Uppal, Hyderabad 500039',
    lines: [
      { sku: 'VL-14', quantity: 20 },
      { sku: 'CV-24', quantity: 20 },
    ],
  };

  it('same SKUs, quantities and location in any order and case is a duplicate', () => {
    expect(
      isSameOrder(po, {
        deliveryLocation: 'meridian hyderabad office plot 14 ida uppal hyderabad 500039',
        lines: [
          { sku: 'CV-24', quantity: 20 },
          { sku: 'VL-14', quantity: 20 },
        ],
      }),
    ).toBe(true);
  });

  it('a different quantity or location is not a duplicate', () => {
    expect(isSameOrder(po, { ...po, lines: [{ sku: 'VL-14', quantity: 21 }, po.lines[1]] })).toBe(
      false,
    );
    expect(isSameOrder(po, { ...po, deliveryLocation: 'Meridian Pune office' })).toBe(false);
    expect(
      linesKey([
        { sku: 'B', quantity: 1 },
        { sku: 'A', quantity: 2 },
      ]),
    ).toBe('A:2|B:1');
  });
});

describe('document numbers', () => {
  it('formats REQ, PO and GRN numbers like the brief', () => {
    expect(formatDocumentNumber('REQ', { year: 2026, value: 457 })).toBe('REQ-2026-0457');
    expect(formatDocumentNumber('PO', { year: 2026, value: 794, orgCode: 'MI-00418' })).toBe(
      'PO-MI-26-00794',
    );
    expect(formatDocumentNumber('GRN', { year: 2026, value: 211 })).toBe('GRN-26-0211');
  });
});
