import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma, prismaAdmin, disconnectAll } from '../../src/db/prisma.js';
import { withOrg } from '../../src/db/withOrg.js';
import { getSeededOrgs } from '../helpers/orgs.js';

let meridian;
let zenith;

beforeAll(async () => {
  ({ meridian, zenith } = await getSeededOrgs());
});
afterAll(disconnectAll);

const vl14Prices = (tx) =>
  tx.contractPrice.findMany({ where: { sku: 'VL-14' }, orderBy: { minQty: 'asc' } });

describe('row-level security: company isolation', () => {
  it("Meridian cannot see Zenith's contract prices", async () => {
    const rows = await withOrg(meridian.id, (tx) =>
      tx.contractPrice.findMany({ where: { organizationId: zenith.id } }),
    );
    expect(rows).toHaveLength(0);
  });

  it('each company sees only its own VL-14 tiers', async () => {
    const m = await withOrg(meridian.id, vl14Prices);
    const z = await withOrg(zenith.id, vl14Prices);
    expect(m.map((r) => r.unitPrice)).toEqual([5490000n, 5270000n, 5050000n]);
    expect(z.map((r) => r.unitPrice)).toEqual([5590000n, 5390000n, 5190000n]);
    expect(m.every((r) => r.organizationId === meridian.id)).toBe(true);
  });

  it('a company only sees its own organization row', async () => {
    const orgs = await withOrg(meridian.id, (tx) => tx.organization.findMany());
    expect(orgs.map((o) => o.orgCode)).toEqual(['MI-00418']);
  });

  it('the app role sees no company rows without withOrg', async () => {
    expect(await prisma.contractPrice.count()).toBe(0);
    expect(await prisma.user.count()).toBe(0);
    expect(await prisma.organization.count()).toBe(0);
  });

  it('can write rows for its own company', async () => {
    const meridianUser = await prismaAdmin.user.findFirstOrThrow({
      where: { organizationId: meridian.id },
    });
    const created = await withOrg(meridian.id, (tx) =>
      tx.notification.create({
        data: { organizationId: meridian.id, userId: meridianUser.id, type: 'TEST', message: 'ok' },
      }),
    );
    expect(created.organizationId).toBe(meridian.id);
    await prismaAdmin.notification.delete({ where: { id: created.id } });
  });

  it("cannot write a row into another company's data", async () => {
    const zenithUser = await prismaAdmin.user.findFirstOrThrow({
      where: { organizationId: zenith.id },
    });
    await expect(
      withOrg(meridian.id, (tx) =>
        tx.notification.create({
          data: { organizationId: zenith.id, userId: zenithUser.id, type: 'TEST', message: 'x' },
        }),
      ),
    ).rejects.toThrow();
  });

  it('the shared catalogue is readable but not writable by the app role', async () => {
    const count = await withOrg(meridian.id, (tx) => tx.catalogItem.count());
    expect(count).toBe(132);
    await expect(
      withOrg(meridian.id, (tx) =>
        tx.catalogItem.update({ where: { sku: 'VL-14' }, data: { stock: 1 } }),
      ),
    ).rejects.toThrow();
  });

  it('the audit log is insert-only for the app role', async () => {
    const row = await withOrg(meridian.id, (tx) =>
      tx.auditLog.create({
        data: { organizationId: meridian.id, action: 'TEST', entity: 'Test', entityId: 't1' },
      }),
    );
    await expect(
      withOrg(meridian.id, (tx) =>
        tx.auditLog.update({ where: { id: row.id }, data: { action: 'CHANGED' } }),
      ),
    ).rejects.toThrow();
    await expect(
      withOrg(meridian.id, (tx) => tx.auditLog.delete({ where: { id: row.id } })),
    ).rejects.toThrow();
  });

  it('rejects an invalid organization id', async () => {
    await expect(withOrg('not-a-uuid', (tx) => tx.user.count())).rejects.toThrow(
      'valid organization id',
    );
  });
});
