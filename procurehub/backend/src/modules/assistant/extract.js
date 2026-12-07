// AI-A step 2: model call 1 turns the buyer's text into structured needs, then code checks
// every number against the buyer's own words (grounding.js) and cleans up the rest.
import { generateJson } from '../../ai/gemini.js';
import { parseIsoDate, toIsoDate } from '../../utils/dates.js';
import { extractSchema } from './assistant.schemas.js';
import { groundExtract } from './grounding.js';

const clean = (list) => [...new Set(list.map((s) => s.trim()).filter(Boolean))];

/**
 * @param message      the buyer's latest message
 * @param earlierTurns [{ message, understood }] oldest first (at most 3)
 * @param categories   catalogue category names
 * @param today        Date (DEMO_TODAY aware)
 * @returns { need: { needs, budget, requiredBy (Date|null), location }, dropped, latencyMs }
 * @throws AiUnavailableError (caller falls back)
 */
export async function extractNeeds({ message, earlierTurns, categories, today }) {
  const { data, latencyMs } = await generateJson({
    promptName: 'assistant_extract',
    input: { message, earlierTurns, categories, today: toIsoDate(today) },
    schema: extractSchema,
  });

  const texts = [...earlierTurns.map((t) => t.message), message];
  const { extract, dropped } = groundExtract(data, texts);

  // Category must be a real catalogue category (case-insensitive), else it is only a keyword.
  const byLower = new Map(categories.map((c) => [c.toLowerCase(), c]));
  const needs = extract.needs
    .map((n) => {
      const category = n.category ? (byLower.get(n.category.toLowerCase()) ?? null) : null;
      const keywords = clean([...n.keywords, ...(n.category && !category ? [n.category] : [])]);
      return { ...n, category, keywords: keywords.slice(0, 6), specs: clean(n.specs) };
    })
    .filter((n) => n.category || n.keywords.length > 0);

  const requiredBy = extract.requiredBy ? parseIsoDate(extract.requiredBy) : null;
  return {
    need: {
      needs,
      budget: extract.budget,
      requiredBy: requiredBy && requiredBy >= today ? requiredBy : null,
      location: extract.location || null,
    },
    dropped,
    latencyMs,
  };
}
