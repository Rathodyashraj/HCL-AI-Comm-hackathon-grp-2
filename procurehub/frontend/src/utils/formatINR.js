// The API sends money as integer paise. These helpers only format; they never do pricing maths.

/** Indian digit grouping: "1506000" -> "15,06,000". */
function groupIndian(digits) {
  if (digits.length <= 3) return digits;
  const head = digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${head},${digits.slice(-3)}`;
}

/** 150600000 -> "₹15,06,000"; paise shown only when non-zero (123456 -> "₹1,234.56"). */
export function formatINR(paise, { symbol = true } = {}) {
  if (paise === null || paise === undefined || Number.isNaN(paise)) return '—';
  const abs = Math.abs(paise);
  const rest = abs % 100;
  const rupees = (abs - rest) / 100; // exact integer division
  const decimals = rest === 0 ? '' : `.${String(rest).padStart(2, '0')}`;
  return `${paise < 0 ? '-' : ''}${symbol ? '₹' : ''}${groupIndian(String(rupees))}${decimals}`;
}
