// Budget check (pure). Amounts are BigInt paise and exclude GST.
// Remaining = annual budget - spent (spent includes committed purchase orders).
import { formatINR } from '../../utils/money.js';

/** { remaining, after, withinBudget } for an order amount against a cost center. */
export function checkBudget({ annualBudget, spent, amount }) {
  const remaining = annualBudget - spent;
  return { remaining, after: remaining - amount, withinBudget: amount <= remaining };
}

/** "This order (INR 21,08,000) exceeds the remaining budget of INR 18,50,000 for CC-PUN-IT." */
export function budgetExceededMessage({ amount, remaining, costCenterCode }) {
  return `This order (${formatINR(amount)}) exceeds the remaining budget of ${formatINR(remaining)} for ${costCenterCode}.`;
}
