// Client-side copies of the registration rules, for instant inline messages.
// Keep in sync with backend/src/modules/auth/gstin.js and auth.schemas.js (the server decides).

export const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

export const GST_STATES = Object.freeze({
  '01': 'Jammu and Kashmir',
  '02': 'Himachal Pradesh',
  '03': 'Punjab',
  '04': 'Chandigarh',
  '05': 'Uttarakhand',
  '06': 'Haryana',
  '07': 'Delhi',
  '08': 'Rajasthan',
  '09': 'Uttar Pradesh',
  10: 'Bihar',
  11: 'Sikkim',
  12: 'Arunachal Pradesh',
  13: 'Nagaland',
  14: 'Manipur',
  15: 'Mizoram',
  16: 'Tripura',
  17: 'Meghalaya',
  18: 'Assam',
  19: 'West Bengal',
  20: 'Jharkhand',
  21: 'Odisha',
  22: 'Chhattisgarh',
  23: 'Madhya Pradesh',
  24: 'Gujarat',
  25: 'Daman and Diu',
  26: 'Dadra and Nagar Haveli and Daman and Diu',
  27: 'Maharashtra',
  28: 'Andhra Pradesh (old)',
  29: 'Karnataka',
  30: 'Goa',
  31: 'Lakshadweep',
  32: 'Kerala',
  33: 'Tamil Nadu',
  34: 'Puducherry',
  35: 'Andaman and Nicobar Islands',
  36: 'Telangana',
  37: 'Andhra Pradesh',
  38: 'Ladakh',
});

export const STATE_NAMES = Object.values(GST_STATES).sort((a, b) => a.localeCompare(b));

export const COMPANY_TYPES = [
  { value: 'PRIVATE_LIMITED', label: 'Private limited company' },
  { value: 'PUBLIC_LIMITED', label: 'Public limited company' },
  { value: 'LLP', label: 'Limited liability partnership (LLP)' },
  { value: 'PARTNERSHIP', label: 'Partnership firm' },
  { value: 'PROPRIETORSHIP', label: 'Sole proprietorship' },
  { value: 'HUF', label: 'Hindu undivided family (HUF)' },
  { value: 'TRUST', label: 'Trust' },
  { value: 'GOVERNMENT', label: 'Government body' },
];

export const PAYMENT_TERMS = [15, 30, 45, 60];

export const stateForGstin = (gstin) => GST_STATES[String(gstin ?? '').slice(0, 2)];

export function gstinError(gstin) {
  if (!gstin) return 'Enter the GSTIN.';
  if (gstin.length !== 15) return `GSTIN must be 15 characters; you entered ${gstin.length}.`;
  if (!GSTIN_REGEX.test(gstin)) return 'GSTIN format is not valid. Example: 36ABCDE1234F1Z5.';
  if (!stateForGstin(gstin)) {
    return `GSTIN state code ${gstin.slice(0, 2)} is not valid; it must be 01 to 38.`;
  }
  return null;
}

export function panError(pan, gstin) {
  if (!pan) return 'Enter the PAN.';
  if (!PAN_REGEX.test(pan)) return 'PAN must be 10 characters like ABCDE1234F.';
  if (gstin && !gstinError(gstin) && gstin.slice(2, 12) !== pan) {
    return `PAN must match characters 3 to 12 of the GSTIN (${gstin.slice(2, 12)}).`;
  }
  return null;
}

export const PASSWORD_RULES = [
  { test: (p) => p.length >= 8, label: 'At least 8 characters' },
  { test: (p) => /[A-Z]/.test(p), label: 'An upper-case letter' },
  { test: (p) => /[a-z]/.test(p), label: 'A lower-case letter' },
  { test: (p) => /[0-9]/.test(p), label: 'A digit' },
  { test: (p) => /[^A-Za-z0-9]/.test(p), label: 'A symbol, for example @ or #' },
];

export function passwordError(password) {
  if (!password) return 'Enter a password.';
  const missing = PASSWORD_RULES.filter((r) => !r.test(password));
  return missing.length
    ? `Password needs: ${missing.map((r) => r.label.toLowerCase()).join(', ')}.`
    : null;
}

export function emailError(email) {
  if (!email) return 'Enter an email address.';
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? null : 'Enter a valid email address.';
}

export const normaliseMobile = (mobile) =>
  String(mobile ?? '')
    .replace(/[\s-]/g, '')
    .replace(/^(\+91|91|0)(?=\d{10}$)/, '');

export function mobileError(mobile) {
  if (!mobile) return 'Enter a mobile number.';
  return /^[6-9][0-9]{9}$/.test(normaliseMobile(mobile))
    ? null
    : 'Enter a 10-digit Indian mobile number.';
}

/** All step-1 problems, keyed like the server's field paths ("company.gstin"). */
export function validateCompany(c) {
  const errors = {};
  if (!c.legalName || c.legalName.trim().length < 3) {
    errors['company.legalName'] = 'Enter the legal name as on the GST certificate.';
  }
  if (!c.companyType) errors['company.companyType'] = 'Choose a company type.';
  const g = gstinError(c.gstin);
  if (g) errors['company.gstin'] = g;
  const p = panError(c.pan, c.gstin);
  if (p) errors['company.pan'] = p;
  if (!c.state) {
    errors['company.state'] = 'Choose a state.';
  } else if (!g && stateForGstin(c.gstin) !== c.state) {
    errors['company.state'] =
      `The GSTIN starts with ${c.gstin.slice(0, 2)}, which is ${stateForGstin(c.gstin)}, not ${c.state}.`;
  }
  if (!c.address || !c.address.trim()) errors['company.address'] = 'Enter the registered address.';
  else if (c.address.trim().length < 10)
    errors['company.address'] = 'Address must be at least 10 characters. Include street, city and PIN code.';
  if (!PAYMENT_TERMS.includes(Number(c.paymentTermsDays))) {
    errors['company.paymentTermsDays'] = 'Choose payment terms.';
  }
  return errors;
}

/** All step-2 problems. */
export function validateAdmin(a) {
  const errors = {};
  if (!a.name || a.name.trim().length < 2) errors['admin.name'] = 'Enter your full name.';
  const e = emailError(a.email?.trim());
  if (e) errors['admin.email'] = e;
  const m = mobileError(a.mobile);
  if (m) errors['admin.mobile'] = m;
  const p = passwordError(a.password ?? '');
  if (p) errors['admin.password'] = p;
  if (!a.confirmPassword) errors['admin.confirmPassword'] = 'Enter the password again.';
  else if (a.confirmPassword !== a.password)
    errors['admin.confirmPassword'] = 'Passwords do not match.';
  return errors;
}
