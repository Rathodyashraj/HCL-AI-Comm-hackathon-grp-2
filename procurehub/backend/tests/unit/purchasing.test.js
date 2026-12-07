import { describe, it, expect } from 'vitest';
import { groupBySupplier } from '../../src/modules/purchasing/purchaseOrder.service.js';
import { timelineLabel } from '../../src/modules/purchasing/purchasing.service.js';

describe('one purchase order per supplier', () => {
  it('groups lines by supplier and keeps their order', () => {
    const supplier = { 'VL-14': 'north', 'PP-A4': 'paper', 'CV-24': 'north' };
    const groups = groupBySupplier(
      [{ sku: 'VL-14' }, { sku: 'PP-A4' }, { sku: 'CV-24' }],
      (sku) => supplier[sku],
    );
    expect([...groups.entries()].map(([id, lines]) => [id, lines.map((l) => l.sku)])).toEqual([
      ['north', ['VL-14', 'CV-24']],
      ['paper', ['PP-A4']],
    ]);
  });
});

describe('PO timeline labels', () => {
  it('describes each event in plain words', () => {
    expect(
      timelineLabel('APPROVAL_APPROVED', { stepNo: 2, title: 'FINANCE_CONTROLLER' }, 'Kavita Rao'),
    ).toBe('Kavita Rao (Finance controller) approved step 2');
    expect(timelineLabel('PO_ISSUED', { poNo: 'PO-MI-26-00795' }, null)).toBe(
      'Purchase order PO-MI-26-00795 issued',
    );
    expect(
      timelineLabel('GOODS_RECEIVED', { grnNo: 'GRN-26-0211', units: 60 }, 'Meera Pillai'),
    ).toBe('Meera Pillai recorded goods receipt GRN-26-0211 (60 units)');
    expect(timelineLabel('SOMETHING_NEW', {}, null)).toBe('something new');
  });
});
