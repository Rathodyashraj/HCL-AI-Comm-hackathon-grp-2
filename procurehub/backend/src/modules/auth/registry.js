// Simulated GST registry check (pure). A company becomes ACTIVE only when the registry
// has an ACTIVE entry for its GSTIN with the same legal name and state.

/** Lower-case, "&" -> "and", "Pvt"/"Ltd" spelled out, punctuation and extra spaces removed. */
export function normalizeLegalName(name) {
  return String(name ?? '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\bpvt\b/g, 'private')
    .replace(/\bltd\b/g, 'limited')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * @param entry GstRegistryEntry row or null
 * @param org   { legalName, state }
 * @returns { matched: true } or { matched: false, reason }
 */
export function checkRegistry(entry, org) {
  if (!entry) {
    return {
      matched: false,
      reason: 'GSTIN not found in the GST registry. Our team will check your documents.',
    };
  }
  if (entry.status !== 'ACTIVE') {
    return {
      matched: false,
      reason: `The GST registry shows this GSTIN as ${entry.status.toLowerCase()}.`,
    };
  }
  if (normalizeLegalName(entry.legalName) !== normalizeLegalName(org.legalName)) {
    return {
      matched: false,
      reason: 'The legal name does not match the GST registry record for this GSTIN.',
    };
  }
  if (entry.state !== org.state) {
    return {
      matched: false,
      reason: 'The state does not match the GST registry record for this GSTIN.',
    };
  }
  return { matched: true };
}
