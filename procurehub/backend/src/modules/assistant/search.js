// AI-A step 4: code searches the catalogue. Only items with a valid contract price for the
// caller's company are candidates (Postgres full-text on name, category, description, specs).
// Always called inside withOrg, so row-level security also limits contract_prices to the caller.
import { loadTiers } from '../catalog/priceBook.js';

const STOP_WORDS = new Set(
  `a an and are as at be by for from get i in is it me my need needs of on or our please
  the to us we with want would like order buy new each per under below above max maximum
  budget inr rs rupees lakh lakhs crore k by before after office team seat seats unit units
  some any about around required needed deliver delivery add also more`.split(/\s+/),
);

/** Search words from free text (used for the fallback when the model is not available). */
export function keywordsFromText(text) {
  const words = String(text ?? '')
    .toLowerCase()
    .match(/[a-z][a-z0-9-]*/g);
  return [...new Set((words ?? []).filter((w) => w.length > 1 && !STOP_WORDS.has(w)))].slice(
    0,
    12,
  );
}

/** A safe OR prefix query for to_tsquery: ["laptop","dock"] -> "laptop:* | dock:*". */
export function toTsQuery(words) {
  const terms = [
    ...new Set(
      words.flatMap((w) =>
        String(w)
          .toLowerCase()
          .split(/[^a-z0-9]+/)
          .filter((t) => t.length > 1),
      ),
    ),
  ].slice(0, 12);
  return terms.map((t) => `${t}:*`).join(' | ');
}

/**
 * Top contract items for a need, best first, with tiers (BigInt paise) attached.
 * @param need { category, keywords, specs }
 */
export async function searchContractItems(tx, ctx, need, limit) {
  const tsq = toTsQuery([...(need.keywords ?? []), ...(need.category ? [need.category] : [])]);
  const category = need.category ?? null;
  if (!tsq && !category) return [];

  const rows = await tx.$queryRaw`
    WITH q AS (SELECT to_tsquery('english', ${tsq}) AS query)
    SELECT ci.sku, ci.name, ci.category, ci.description, ci.unit, ci.specifications,
           ci.list_price AS "listPrice",
           ci.stock, ci.lead_time_days AS "leadTimeDays",
           CASE WHEN lower(ci.category) = lower(${category}::text) THEN 1 ELSE 0 END AS "categoryMatch",
           ts_rank(doc.tsv, q.query) AS rank
    FROM catalog_items ci
    CROSS JOIN q
    CROSS JOIN LATERAL (
      SELECT setweight(to_tsvector('english', ci.name), 'A')
          || setweight(to_tsvector('english', ci.category), 'A')
          || setweight(to_tsvector('english', ci.description), 'B')
          || setweight(to_tsvector('english', ci.specifications::text), 'C') AS tsv
    ) doc
    WHERE ci.status = 'ACTIVE'
      AND EXISTS (
        SELECT 1 FROM contract_prices cp
        WHERE cp.sku = ci.sku
          AND cp.organization_id = ${ctx.organizationId}::uuid
          AND cp.valid_from <= ${ctx.day}::date
          AND (cp.valid_to IS NULL OR cp.valid_to >= ${ctx.day}::date)
      )
      AND (doc.tsv @@ q.query OR lower(ci.category) = lower(${category}::text))
    ORDER BY "categoryMatch" DESC, rank DESC, ci.name ASC
    LIMIT ${limit}`;

  return attachTiers(tx, ctx, rows);
}

async function attachTiers(tx, ctx, rows) {
  if (rows.length === 0) return [];
  const tiers = await loadTiers(
    tx,
    ctx,
    rows.map((r) => r.sku),
  );
  return rows.map((r) => ({
    sku: r.sku,
    name: r.name,
    category: r.category,
    description: r.description,
    unit: r.unit,
    specifications: r.specifications,
    listPrice: BigInt(r.listPrice),
    stock: Number(r.stock),
    leadTimeDays: Number(r.leadTimeDays),
    tiers: tiers.get(r.sku) ?? [],
  }));
}
