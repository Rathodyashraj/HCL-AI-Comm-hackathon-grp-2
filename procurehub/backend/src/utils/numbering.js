// Document numbers from the Counter table: REQ-2026-0457, PO-MI-26-00794, GRN-26-0211.
// Call inside the same transaction that saves the document, so a rolled-back save
// does not use up a number. The UPDATE ... increment row-locks the counter, so two
// requests never get the same number.

/** Formats a document number (pure). orgCode is like "MI-00418". */
export function formatDocumentNumber(key, { year, value, orgCode }) {
  const yy = String(year % 100).padStart(2, '0');
  switch (key) {
    case 'REQ':
      return `REQ-${year}-${String(value).padStart(4, '0')}`;
    case 'PO':
      return `PO-${orgCode.split('-')[0]}-${yy}-${String(value).padStart(5, '0')}`;
    case 'GRN':
      return `GRN-${yy}-${String(value).padStart(4, '0')}`;
    default:
      throw new Error(`Unknown document type ${key}`);
  }
}

/** Takes the next value of a company's counter (creates the counter at 1 if missing). */
export async function nextCounterValue(tx, { organizationId, key, year }) {
  const counter = await tx.counter.upsert({
    where: { organizationId_key_year: { organizationId, key, year } },
    update: { nextValue: { increment: 1 } },
    create: { organizationId, key, year, nextValue: 2 },
  });
  return counter.nextValue - 1;
}

/** Next formatted number, e.g. await nextDocumentNumber(tx, { organizationId, orgCode, key: 'REQ', year: 2026 }). */
export async function nextDocumentNumber(tx, { organizationId, orgCode, key, year }) {
  const value = await nextCounterValue(tx, { organizationId, key, year });
  return formatDocumentNumber(key, { year, value, orgCode });
}
