import { describe, it, expect } from 'vitest';
import { checkRegistry, normalizeLegalName } from '../../src/modules/auth/registry.js';
import { homeFor } from '../../src/modules/auth/home.js';

const entry = {
  gstin: '29AAKCA1234B1Z5',
  legalName: 'Aurora Components Private Limited',
  state: 'Karnataka',
  status: 'ACTIVE',
};

describe('simulated GST registry check', () => {
  it('matches on legal name and state', () => {
    expect(checkRegistry(entry, { legalName: entry.legalName, state: 'Karnataka' })).toEqual({
      matched: true,
    });
  });

  it('treats "Pvt. Ltd." and case differences as the same name', () => {
    expect(normalizeLegalName('AURORA Components Pvt. Ltd.')).toBe(
      'aurora components private limited',
    );
    expect(
      checkRegistry(entry, { legalName: 'Aurora Components Pvt Ltd', state: 'Karnataka' }).matched,
    ).toBe(true);
  });

  it('stays pending with a reason when not found, cancelled or mismatched', () => {
    const org = { legalName: entry.legalName, state: 'Karnataka' };
    expect(checkRegistry(null, org).reason).toMatch(/not found/);
    expect(checkRegistry({ ...entry, status: 'CANCELLED' }, org).reason).toMatch(/cancelled/);
    expect(checkRegistry(entry, { ...org, legalName: 'Aurora Parts Limited' }).reason).toMatch(
      /legal name/,
    );
    expect(checkRegistry(entry, { ...org, state: 'Kerala' }).reason).toMatch(/state/);
  });
});

describe('role homes', () => {
  it('sends each role to its own page', () => {
    expect(homeFor(['BUYER'])).toBe('/catalog');
    expect(homeFor(['APPROVER'])).toBe('/approvals');
    expect(homeFor(['MANAGER'])).toBe('/approvals');
    expect(homeFor(['FINANCE'])).toBe('/invoices');
    expect(homeFor(['ADMIN'])).toBe('/admin/documents');
    expect(homeFor(['ADMIN', 'BUYER'])).toBe('/catalog');
  });
});
