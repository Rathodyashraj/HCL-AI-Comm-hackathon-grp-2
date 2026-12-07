// Number grounding (pure). The model only copies numbers out of the buyer's text; it never
// invents one we use. Every quantity, price limit and budget it returns must appear in what
// the buyer typed in this chat session, otherwise code drops it (a dropped quantity leads to a
// clarifying question, a dropped limit or budget falls back to the cost center's remaining budget).
import { business } from '../../config/business.js';

const WORDS = {
  a: 1,
  an: 1,
  one: 1,
  single: 1,
  two: 2,
  pair: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  dozen: 12,
  fifteen: 15,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  hundred: 100,
};

const MULTIPLIERS = [
  [/^(crores?|cr)$/i, 10000000],
  [/^(lakhs?|lacs?|l)$/i, 100000],
  [/^(million|mn)$/i, 1000000],
  [/^(thousand|k)$/i, 1000],
];

// "16,00,000", "1600000", "3,000.50", "1.6", each optionally followed by a unit word.
const NUMBER =
  /(\d{1,3}(?:,\d{2,3})+|\d+)(\.\d+)?\s*(crores?|cr|lakhs?|lacs?|l|million|mn|thousand|k)?\b/gi;

/** Every number written in the text, with lakh/crore/k expanded: "16 lakh" -> 1600000. */
export function numbersInText(text) {
  const found = new Set();
  const source = String(text ?? '');
  for (const match of source.matchAll(NUMBER)) {
    const base = Number(`${match[1].replaceAll(',', '')}${match[2] ?? ''}`);
    if (!Number.isFinite(base)) continue;
    found.add(base);
    const unit = match[3];
    if (unit) {
      const [, mult] = MULTIPLIERS.find(([re]) => re.test(unit)) ?? [];
      if (mult) found.add(Math.round(base * mult));
    }
  }
  for (const word of source.toLowerCase().match(/[a-z]+/g) ?? []) {
    if (WORDS[word] !== undefined) found.add(WORDS[word]);
  }
  return found;
}

const isPositiveInt = (n) => Number.isSafeInteger(n) && n > 0;

/**
 * Keeps only numbers the buyer actually wrote.
 * @param extract  validated reply of the extract_need call
 * @param texts    the buyer's messages in this session (current one last)
 * @returns { extract, dropped: ['budget' | 'maxUnitPrice:<needIndex>' | 'quantity:<needIndex>'] }
 */
export function groundExtract(extract, texts) {
  const numbers = numbersInText(texts.join('\n'));
  const grounded = (n) => typeof n === 'number' && numbers.has(n);
  const dropped = [];

  const needs = extract.needs.map((need, i) => {
    let { quantity, maxUnitPrice } = need;
    if (quantity !== null) {
      const ok =
        isPositiveInt(quantity) && quantity <= business.maxLineQuantity && grounded(quantity);
      if (!ok) {
        dropped.push(`quantity:${i}`);
        quantity = null;
      }
    }
    if (maxUnitPrice !== null && !(maxUnitPrice > 0 && grounded(maxUnitPrice))) {
      dropped.push(`maxUnitPrice:${i}`);
      maxUnitPrice = null;
    }
    return { ...need, quantity, maxUnitPrice };
  });

  let { budget } = extract;
  if (budget !== null && !(budget > 0 && grounded(budget))) {
    dropped.push('budget');
    budget = null;
  }
  return { extract: { ...extract, needs, budget }, dropped };
}
