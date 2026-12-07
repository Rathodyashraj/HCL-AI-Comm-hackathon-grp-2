// Approval route (pure). Built from the active ApprovalRule rows (matrix 2026.2) and the
// order subtotal excluding GST, in BigInt paise.
//
//   up to 50,000, all on contract, within budget -> auto-approved
//   50,000.01 to 5,00,000                        -> Department head
//   5,00,000.01 to 25,00,000                     -> Department head, Finance controller
//   above 25,00,000                              -> Department head, Finance controller, CFO
//   any off-contract line                        -> Procurement manager added, whatever the value
//
// The Procurement manager goes first: they confirm the off-contract purchase before the
// budget approvers spend time on it. For a small off-contract order they are the only step.

export const TITLE_LABELS = Object.freeze({
  DEPT_HEAD: 'Department head',
  FINANCE_CONTROLLER: 'Finance controller',
  CFO: 'CFO',
  PROCUREMENT_MANAGER: 'Procurement manager',
});

/** The matrix band that contains the subtotal. */
export function findBand(rules, subtotal) {
  const band = rules.find(
    (r) =>
      r.active !== false &&
      subtotal >= r.minValue &&
      (r.maxValue === null || subtotal <= r.maxValue),
  );
  if (!band) throw new Error(`No approval rule covers a subtotal of ${subtotal} paise.`);
  return band;
}

/**
 * @param rules            active ApprovalRule rows ({ version, minValue, maxValue, approverTitles, autoApprove })
 * @param subtotal         order subtotal excluding GST (BigInt paise)
 * @param hasOffContract   any line without a contract price
 * @param withinBudget     auto-approval also needs the order to fit the budget
 * @param offContractTitle title added for off-contract lines (from config)
 * @returns { version, autoApprove, steps: [title, ...] }
 */
export function approvalRoute({ rules, subtotal, hasOffContract, withinBudget, offContractTitle }) {
  const band = findBand(rules, subtotal);
  const steps = [...band.approverTitles];
  if (hasOffContract && !steps.includes(offContractTitle)) steps.unshift(offContractTitle);
  const autoApprove = band.autoApprove && !hasOffContract && withinBudget && steps.length === 0;
  return { version: band.version, autoApprove, steps };
}
