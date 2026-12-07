// AI-A step 5: model call 2 picks one SKU per need from its shortlist, with a one-line reason.
// The model never sees prices. Code rejects any SKU that was not on that need's shortlist and
// then uses the best search match instead, with a reason written from its specifications.
import { generateJson } from '../../ai/gemini.js';
import { chooseSchema } from './assistant.schemas.js';

/** A short factual reason from an item's specifications (used when the model's pick is rejected). */
export function specReason(item) {
  const specs = Object.values(item.specifications ?? {})
    .filter((v) => typeof v === 'string' || typeof v === 'number')
    .slice(0, 3)
    .join(', ');
  return specs ? `Best catalogue match: ${specs}` : `Best catalogue match for ${item.category}`;
}

/** Removes anything instruction-like or numeric-money-like from a model reason. */
function tidyReason(text) {
  const line = String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  // Reasons must not carry prices: the model has none, so a rupee amount here is made up.
  if (!line || /(₹|\binr\b|\brs\.?\s*\d|rupee)/i.test(line)) return null;
  return line.slice(0, 200);
}

/**
 * @param tasks [{ needIndex, need, candidates }] needs that have at least one candidate
 * @returns { picks: Map(needIndex -> { item, reason, fromModel }), rejected: [needIndex] , latencyMs }
 * @throws AiUnavailableError (caller falls back)
 */
export async function chooseItems(tasks) {
  const picks = new Map();
  if (tasks.length === 0) return { picks, rejected: [], latencyMs: 0 };

  const input = {
    needs: tasks.map(({ needIndex, need, candidates }) => ({
      needIndex,
      need: {
        category: need.category,
        keywords: need.keywords,
        quantity: need.quantity,
        specs: need.specs,
      },
      shortlist: candidates.map((c) => ({
        sku: c.sku,
        name: c.name,
        category: c.category,
        description: c.description,
        specifications: c.specifications,
        stockStatus: c.stockStatus,
        leadTimeDays: c.leadTimeDays,
      })),
    })),
  };
  const { data, latencyMs } = await generateJson({
    promptName: 'assistant_choose',
    input,
    schema: chooseSchema,
  });

  const rejected = [];
  for (const { needIndex, candidates } of tasks) {
    const choice = data.choices.find((c) => c.needIndex === needIndex);
    const item = choice && candidates.find((c) => c.sku === choice.sku.trim().toUpperCase());
    if (item) {
      picks.set(needIndex, {
        item,
        reason: tidyReason(choice.reason) ?? specReason(item),
        fromModel: true,
      });
    } else {
      if (choice) rejected.push(needIndex);
      picks.set(needIndex, {
        item: candidates[0],
        reason: specReason(candidates[0]),
        fromModel: false,
      });
    }
  }
  return { picks, rejected, latencyMs };
}
