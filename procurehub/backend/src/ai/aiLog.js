// One AiInteraction row per AI request (AI-A or AI-B), for audit and the AI evidence.
// The question and the stored response are masked: no raw GSTIN, PAN, email or mobile.
import { withOrg } from '../db/withOrg.js';
import { maskDeep, maskText } from '../utils/mask.js';

const MODULES = ['ASSISTANT', 'KNOWLEDGE'];
const CONFIDENCE = ['HIGH', 'MEDIUM', 'LOW', 'NOT_FOUND'];

/** Converts BigInt and Date to JSON-safe values, then masks every string. */
const safeJson = (value) =>
  value === undefined || value === null
    ? undefined
    : maskDeep(
        JSON.parse(JSON.stringify(value, (_k, v) => (typeof v === 'bigint' ? v.toString() : v))),
      );

/**
 * @param user { id, organizationId } from the JWT
 * @param entry { module, question, response?, sources?, confidence?, latencyMs?, fallbackUsed? }
 */
export async function logAiInteraction(user, entry) {
  if (!MODULES.includes(entry.module)) throw new Error(`Unknown AI module ${entry.module}`);
  const confidence = CONFIDENCE.includes(entry.confidence) ? entry.confidence : null;
  return withOrg(user.organizationId, (tx) =>
    tx.aiInteraction.create({
      data: {
        organizationId: user.organizationId,
        userId: user.id,
        module: entry.module,
        questionMasked: maskText(String(entry.question ?? '')).slice(0, 4000),
        responseJson: safeJson(entry.response),
        sources: safeJson(entry.sources),
        confidence,
        latencyMs: Number.isFinite(entry.latencyMs) ? Math.round(entry.latencyMs) : null,
        fallbackUsed: Boolean(entry.fallbackUsed),
      },
    }),
  );
}
