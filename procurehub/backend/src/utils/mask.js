// Masks personal and tax identifiers before text is logged or sent to an AI model.
// Example: 36ABCDE1234F1Z5 -> 36ABCDE****F1Z5, ABCDE1234F -> ABCDE****F.

const GSTIN = /\b(\d{2}[A-Z]{5})\d{4}([A-Z][1-9A-Z]Z[0-9A-Z])\b/g;
const PAN = /\b([A-Z]{5})\d{4}([A-Z])\b/g;
const EMAIL = /\b([A-Za-z0-9])[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/g;
// Indian mobile: optional +91 / 91 / 0 prefix, then 10 digits starting 6 to 9,
// optionally written as 5 + 5 digits ("98765 43210").
const MOBILE = /(?<!\d)(?:\+?91[\s-]?|0)?[6-9]\d{4}[\s-]?\d(\d{4})(?!\d)/g;

export function maskText(text) {
  if (typeof text !== 'string' || text.length === 0) return text;
  return text
    .replace(GSTIN, '$1****$2') // before PAN, since a GSTIN contains a PAN
    .replace(PAN, '$1****$2')
    .replace(EMAIL, '$1***@$2')
    .replace(MOBILE, '******$1');
}

/** Masks every string inside a plain object or array (returns a copy). */
export function maskDeep(value) {
  if (typeof value === 'string') return maskText(value);
  if (Array.isArray(value)) return value.map(maskDeep);
  if (value && typeof value === 'object' && value.constructor === Object) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, maskDeep(v)]));
  }
  return value;
}
