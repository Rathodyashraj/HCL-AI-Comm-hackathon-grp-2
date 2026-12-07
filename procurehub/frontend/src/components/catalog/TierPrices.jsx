import { formatINR } from '../../utils/formatINR.js';

/** "1–9", "10–49", "50+" */
export const tierLabel = (tier) =>
  tier.maxQty === null ? `${tier.minQty}+` : `${tier.minQty}–${tier.maxQty}`;

/**
 * The tier the server would apply for a quantity. Used only to highlight a column;
 * the price that counts always comes from the server (cart / price endpoint).
 */
export function appliedTierMin(tiers, quantity) {
  let applied = null;
  for (const t of tiers) if (t.minQty <= quantity) applied = t.minQty;
  return applied;
}

/** Contract volume tiers with the applied one highlighted. */
export default function TierPrices({ tiers, appliedMinQty, compact = false }) {
  if (!tiers.length) return <span className="text-xs text-slate-500">Not on contract</span>;
  return (
    <ul className={`flex flex-wrap gap-1.5 ${compact ? '' : 'sm:flex-nowrap'}`}>
      {tiers.map((tier) => {
        const applied = tier.minQty === appliedMinQty;
        return (
          <li
            key={tier.minQty}
            className={`rounded-md border px-2 py-1 text-center text-xs ${
              applied
                ? 'border-indigo-500 bg-indigo-50 font-semibold text-indigo-800'
                : 'border-slate-200 text-slate-600'
            }`}
          >
            <span className="block text-[11px] text-slate-500">{tierLabel(tier)}</span>
            <span>{formatINR(tier.unitPrice)}</span>
            {applied && <span className="sr-only"> (applies to your quantity)</span>}
          </li>
        );
      })}
    </ul>
  );
}
