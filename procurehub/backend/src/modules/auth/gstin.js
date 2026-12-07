// GSTIN and PAN format rules (pure). The frontend copy in frontend/src/utils/validators.js
// must stay in sync; the server is the authority.
//
// Deliberately NOT checked:
// - the GSTIN mod-36 checksum: the brief's demo GSTIN 36ABCDE1234F1Z5 fails it;
// - the PAN 4th letter vs company type: the brief's PAN ABCDE1234F has "D", which is not a
//   valid PAN entity letter, yet the brief treats it as valid.

export const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

// GST state codes 01 to 38.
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

/** State names in alphabetical order (for the state dropdown and validation). */
export const STATE_NAMES = Object.freeze(
  Object.values(GST_STATES).sort((a, b) => a.localeCompare(b)),
);

/** State name for a GSTIN's first two digits, or undefined. */
export const stateForGstin = (gstin) => GST_STATES[String(gstin ?? '').slice(0, 2)];

/** Problems with a GSTIN (empty array = valid). Expects upper-case, trimmed input. */
export function gstinErrors(gstin) {
  if (!gstin) return ['Enter the GSTIN.'];
  if (gstin.length !== 15) {
    return [`GSTIN must be 15 characters; you entered ${gstin.length}.`];
  }
  if (!GSTIN_REGEX.test(gstin)) {
    return ['GSTIN format is not valid. Example: 36ABCDE1234F1Z5.'];
  }
  if (!stateForGstin(gstin)) {
    return [`GSTIN state code ${gstin.slice(0, 2)} is not valid; it must be 01 to 38.`];
  }
  return [];
}

/** Problems with a PAN (empty array = valid). Expects upper-case, trimmed input. */
export function panErrors(pan) {
  if (!pan) return ['Enter the PAN.'];
  if (!PAN_REGEX.test(pan)) return ['PAN must be 10 characters like ABCDE1234F.'];
  return [];
}

/** A GSTIN embeds the PAN as characters 3 to 12. */
export const panMatchesGstin = (pan, gstin) => gstin.slice(2, 12) === pan;
