import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import bcrypt from 'bcryptjs';
import { prismaAdmin, disconnectAll } from '../../src/db/prisma.js';
import { withOrg } from '../../src/db/withOrg.js';
import { getSeededOrgs } from '../helpers/orgs.js';

let meridian;

beforeAll(async () => {
  ({ meridian } = await getSeededOrgs());
});
afterAll(disconnectAll);

const inr = (rupees) => BigInt(rupees) * 100n;

describe('seed data matches the brief', () => {
  it('CC-PUN-IT has INR 18,50,000 remaining', async () => {
    const cc = await withOrg(meridian.id, (tx) =>
      tx.costCenter.findFirstOrThrow({ where: { code: 'CC-PUN-IT' } }),
    );
    expect(cc.annualBudget - cc.spent).toBe(inr(1850000));
  });

  it('PO-MI-26-00794 has 8 chairs backordered, revised to 5 Dec', async () => {
    const po = await withOrg(meridian.id, (tx) =>
      tx.purchaseOrder.findFirstOrThrow({
        where: { poNo: 'PO-MI-26-00794' },
        include: { lines: true },
      }),
    );
    expect(po.status).toBe('PARTLY_RECEIVED');
    expect(po.subtotal).toBe(inr(1506000));
    const chairs = po.lines.find((l) => l.sku === 'EL-T2');
    expect(chairs.qtyOrdered - chairs.qtyReceived).toBe(8);
    expect(chairs.promisedDate.toISOString().slice(0, 10)).toBe('2026-11-28');
    expect(chairs.revisedDate.toISOString().slice(0, 10)).toBe('2026-12-05');
  });

  it('Meridian tier prices for the six brief SKUs', async () => {
    const rows = await withOrg(meridian.id, (tx) =>
      tx.contractPrice.findMany({
        where: { sku: { in: ['VL-14', 'CV-24', 'DK-C1', 'EL-T2', 'PP-A4', 'HS-H200'] } },
        orderBy: [{ sku: 'asc' }, { minQty: 'asc' }],
      }),
    );
    const tiers = {};
    for (const r of rows) (tiers[r.sku] ??= []).push([r.minQty, r.unitPrice / 100n]);
    expect(tiers).toEqual({
      'VL-14': [
        [1, 54900n],
        [10, 52700n],
        [50, 50500n],
      ],
      'CV-24': [
        [1, 9400n],
        [10, 8900n],
        [50, 8500n],
      ],
      'DK-C1': [
        [1, 7900n],
        [10, 7500n],
        [50, 7200n],
      ],
      'EL-T2': [
        [1, 6600n],
        [10, 6200n],
        [50, 5900n],
      ],
      'PP-A4': [
        [1, 1120n],
        [50, 1050n],
      ],
      'HS-H200': [[1, 3450n]],
    });
  });

  it('Meridian has 132 contract items', async () => {
    const skus = await withOrg(meridian.id, (tx) =>
      tx.contractPrice.findMany({ distinct: ['sku'], select: { sku: true } }),
    );
    expect(skus).toHaveLength(132);
  });

  it('the three invoices carry the brief amounts and due dates', async () => {
    const invoices = await withOrg(meridian.id, (tx) =>
      tx.invoice.findMany({ orderBy: { invoiceNo: 'asc' } }),
    );
    expect(
      invoices.map((i) => [i.invoiceNo, i.amount, i.dueDate.toISOString().slice(0, 10)]),
    ).toEqual([
      ['INV-26-7731', inr(1453760), '2026-12-23'],
      ['INV-26-7742', inr(180540), '2026-12-24'],
      ['INV-26-7758', inr(87792), '2026-12-25'],
    ]);
  });

  it('the three-way match sets Matched / On hold +2.0% / Matched partial', async () => {
    const invoices = await withOrg(meridian.id, (tx) =>
      tx.invoice.findMany({ orderBy: { invoiceNo: 'asc' } }),
    );
    expect(invoices.map((i) => [i.invoiceNo, i.status, i.varianceBp])).toEqual([
      ['INV-26-7731', 'MATCHED', 0],
      ['INV-26-7742', 'ON_HOLD', 200],
      ['INV-26-7758', 'MATCHED_PARTIAL', 0],
    ]);
    expect(invoices[1].holdReason).toBe(
      'DK-C1 billed at INR 7,650 against INR 7,500 on the PO (+2.0%), above the 1% tolerance.',
    );
  });

  it('the next requisition number will be REQ-2026-0457', async () => {
    const counter = await withOrg(meridian.id, (tx) =>
      tx.counter.findFirstOrThrow({ where: { key: 'REQ', year: 2026 } }),
    );
    expect(counter.nextValue).toBe(457);
  });

  it('has the 9 demo accounts with password Demo@1234', async () => {
    // Other test files register extra companies, so count only the seeded demo domains.
    const users = await prismaAdmin.user.findMany({
      where: {
        OR: [
          { email: { endsWith: '@meridian-ind.example' } },
          { email: { endsWith: '@zenith-tex.example' } },
        ],
      },
    });
    expect(users).toHaveLength(9);
    const rohan = users.find((u) => u.email === 'rohan.mehta@meridian-ind.example');
    expect(await bcrypt.compare('Demo@1234', rohan.passwordHash)).toBe(true);
  });

  it('loads approval matrix 2026.2 with four bands', async () => {
    const rules = await withOrg(meridian.id, (tx) =>
      tx.approvalRule.findMany({ where: { active: true }, orderBy: { minValue: 'asc' } }),
    );
    expect(rules.map((r) => r.approverTitles)).toEqual([
      [],
      ['DEPT_HEAD'],
      ['DEPT_HEAD', 'FINANCE_CONTROLLER'],
      ['DEPT_HEAD', 'FINANCE_CONTROLLER', 'CFO'],
    ]);
    expect(rules.every((r) => r.version === '2026.2')).toBe(true);
  });
});
