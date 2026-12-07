import { describe, it, expect } from 'vitest';
import { maskDeep, maskText } from '../../src/utils/mask.js';

describe('maskText', () => {
  it('masks GSTIN, PAN, email and mobile', () => {
    expect(maskText('GSTIN 36ABCDE1234F1Z5')).toBe('GSTIN 36ABCDE****F1Z5');
    expect(maskText('PAN ABCDE1234F')).toBe('PAN ABCDE****F');
    expect(maskText('mail rohan.mehta@meridian-ind.example')).toBe(
      'mail r***@meridian-ind.example',
    );
    expect(maskText('call 9876543210')).toBe('call ******3210');
    expect(maskText('call +91 98765 43210')).toBe('call ******3210');
    expect(maskText('call 09876543210')).toBe('call ******3210');
  });

  it('masks several identifiers in one string', () => {
    expect(maskText('36ABCDE1234F1Z5 / a.b@x.example / 9123456789')).toBe(
      '36ABCDE****F1Z5 / a***@x.example / ******6789',
    );
  });

  it('leaves amounts, SKUs and document numbers alone', () => {
    const text = 'PO-MI-26-00794 VL-14 x 20 = 150600000 paise, REQ-2026-0457';
    expect(maskText(text)).toBe(text);
  });

  it('passes non-strings through', () => {
    expect(maskText(undefined)).toBeUndefined();
    expect(maskText('')).toBe('');
  });
});

describe('maskDeep', () => {
  it('masks strings inside nested objects and arrays', () => {
    expect(
      maskDeep({ gstin: '36ABCDE1234F1Z5', users: [{ email: 'x@y.example', age: 3 }], ok: true }),
    ).toEqual({ gstin: '36ABCDE****F1Z5', users: [{ email: 'x***@y.example', age: 3 }], ok: true });
  });
});
