// Invoice summary tiles (pure). Amounts include GST, in BigInt paise.
//   Open          every invoice not yet released for payment
//   Ready to pay  MATCHED + MATCHED_PARTIAL
//   On hold       ON_HOLD
//   Next due      earliest due date among open invoices

const READY = ['MATCHED', 'MATCHED_PARTIAL'];

export function invoiceTiles(invoices) {
  let open = 0n;
  let readyToPay = 0n;
  let onHold = 0n;
  let nextDue = null;
  const counts = { open: 0, readyToPay: 0, onHold: 0 };

  for (const inv of invoices) {
    if (inv.status === 'RELEASED') continue;
    open += inv.amount;
    counts.open += 1;
    if (READY.includes(inv.status)) {
      readyToPay += inv.amount;
      counts.readyToPay += 1;
    }
    if (inv.status === 'ON_HOLD') {
      onHold += inv.amount;
      counts.onHold += 1;
    }
    if (!nextDue || inv.dueDate < nextDue) nextDue = inv.dueDate;
  }
  return { open, readyToPay, onHold, nextDue, counts };
}
