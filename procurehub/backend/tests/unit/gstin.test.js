import { describe, it, expect } from 'vitest';
import {
  STATE_NAMES,
  gstinErrors,
  panErrors,
  panMatchesGstin,
  stateForGstin,
} from '../../src/modules/auth/gstin.js';
import { registerSchema } from '../../src/modules/auth/auth.schemas.js';

const validBody = () => ({
  company: {
    legalName: 'Aurora Components Private Limited',
    companyType: 'PRIVATE_LIMITED',
    gstin: '29AAKCA1234B1Z5',
    pan: 'AAKCA1234B',
    state: 'Karnataka',
    address: '12 MG Road, Bengaluru 560001',
    paymentTermsDays: 30,
  },
  admin: {
    name: 'Asha Rao',
    email: 'asha.rao@aurora.example',
    mobile: '9876543210',
    password: 'Strong@123',
  },
});

const issues = (body) =>
  registerSchema.safeParse(body).error?.issues.map((i) => [i.path.join('.'), i.message]) ?? [];

describe('GSTIN rules', () => {
  it("accepts the brief's demo GSTIN (even though its checksum is wrong)", () => {
    expect(gstinErrors('36ABCDE1234F1Z5')).toEqual([]);
    expect(stateForGstin('36ABCDE1234F1Z5')).toBe('Telangana');
  });

  it('rejects a 14-character GSTIN with a clear message', () => {
    expect(gstinErrors('36ABCDE1234F1Z')).toEqual(['GSTIN must be 15 characters; you entered 14.']);
  });

  it('rejects a wrong format', () => {
    expect(gstinErrors('36ABCDE1234F1X5')[0]).toMatch(/format is not valid/);
    expect(gstinErrors('')).toEqual(['Enter the GSTIN.']);
  });

  it('only allows state codes 01 to 38', () => {
    expect(gstinErrors('00ABCDE1234F1Z5')[0]).toMatch(/state code 00/);
    expect(gstinErrors('39ABCDE1234F1Z5')[0]).toMatch(/state code 39/);
    expect(gstinErrors('01ABCDE1234F1Z5')).toEqual([]);
    expect(gstinErrors('38ABCDE1234F1Z5')).toEqual([]);
    expect(STATE_NAMES).toHaveLength(38);
  });
});

describe('PAN rules', () => {
  it("accepts the brief's PAN and checks it against GSTIN characters 3 to 12", () => {
    expect(panErrors('ABCDE1234F')).toEqual([]);
    expect(panMatchesGstin('ABCDE1234F', '36ABCDE1234F1Z5')).toBe(true);
    expect(panMatchesGstin('ABCDE9999F', '36ABCDE1234F1Z5')).toBe(false);
  });

  it('rejects a malformed PAN', () => {
    expect(panErrors('ABCD1234F')[0]).toMatch(/10 characters/);
  });
});

describe('registration schema', () => {
  it('accepts a valid body and normalises GSTIN, email and mobile', () => {
    const body = validBody();
    body.company.gstin = ' 29aakca1234b1z5 ';
    body.admin.email = ' Asha.Rao@Aurora.example ';
    body.admin.mobile = '+91 98765 43210';
    const parsed = registerSchema.parse(body);
    expect(parsed.company.gstin).toBe('29AAKCA1234B1Z5');
    expect(parsed.admin.email).toBe('asha.rao@aurora.example');
    expect(parsed.admin.mobile).toBe('9876543210');
  });

  it('rejects a PAN that does not match the GSTIN', () => {
    const body = validBody();
    body.company.pan = 'AAKCA9999B';
    expect(issues(body)).toEqual([
      ['company.pan', 'PAN must match characters 3 to 12 of the GSTIN (AAKCA1234B).'],
    ]);
  });

  it('rejects a state that does not match the GSTIN state code', () => {
    const body = validBody();
    body.company.state = 'Gujarat';
    expect(issues(body)).toEqual([
      ['company.state', 'The GSTIN starts with 29, which is Karnataka, not Gujarat.'],
    ]);
  });

  it('enforces the password policy', () => {
    const body = validBody();
    body.admin.password = 'password';
    expect(issues(body).map(([, m]) => m)).toEqual([
      'Password needs an upper-case letter.',
      'Password needs a digit.',
      'Password needs a symbol, for example @ or #.',
    ]);
  });
});
