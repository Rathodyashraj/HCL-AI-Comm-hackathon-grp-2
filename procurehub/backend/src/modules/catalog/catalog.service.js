import { withOrg } from '../../db/withOrg.js';
import { AppError, ErrorCode } from '../../utils/errors.js';
import {
  itemSelect,
  loadPricingContext,
  loadTiers,
  priceLines,
  pricedOrderToJson,
  toCatalogItemJson,
  validOn,
} from './priceBook.js';

/** Builds the Prisma filter for a catalogue search. */
function searchWhere(q, ctx) {
  const and = [{ status: 'ACTIVE' }];

  // Every word must appear in the name, SKU, category or description.
  const words = (q.query ?? '').split(/\s+/).filter(Boolean).slice(0, 8);
  for (const word of words) {
    and.push({
      OR: ['name', 'sku', 'category', 'description'].map((field) => ({
        [field]: { contains: word, mode: 'insensitive' },
      })),
    });
  }
  if (q.category) and.push({ category: q.category });
  if (q.shipsWithinDays) {
    and.push({ stock: { gt: 0 }, leadTimeDays: { lte: q.shipsWithinDays } });
  }
  if (q.contractOnly) {
    and.push({
      contractPrices: { some: { organizationId: ctx.organizationId, ...validOn(ctx.day) } },
    });
  }
  return { AND: and };
}

export function listCategories(user) {
  return withOrg(user.organizationId, async (tx) => {
    const rows = await tx.catalogItem.groupBy({
      by: ['category'],
      where: { status: 'ACTIVE' },
      _count: { _all: true },
      orderBy: { category: 'asc' },
    });
    return rows.map((r) => ({ name: r.category, itemCount: r._count._all }));
  });
}

export function searchItems(user, q) {
  return withOrg(user.organizationId, async (tx) => {
    const ctx = await loadPricingContext(tx, user.organizationId);
    const pricing = ctx.contractVisible ? 'CONTRACT' : 'LIST';
    const empty = { items: [], page: q.page, size: q.size, total: 0, totalPages: 0, pricing };

    // A pending company has no visible contract prices, so "contract only" finds nothing.
    if (q.contractOnly && !ctx.contractVisible) return empty;

    const where = searchWhere(q, ctx);
    const [total, items] = await Promise.all([
      tx.catalogItem.count({ where }),
      tx.catalogItem.findMany({
        where,
        select: itemSelect,
        orderBy: [{ category: 'asc' }, { name: 'asc' }],
        skip: (q.page - 1) * q.size,
        take: q.size,
      }),
    ]);
    const tiers = await loadTiers(
      tx,
      ctx,
      items.map((i) => i.sku),
    );
    return {
      ...empty,
      items: items.map((i) => toCatalogItemJson(i, tiers.get(i.sku))),
      total,
      totalPages: Math.ceil(total / q.size),
    };
  });
}

export function getItem(user, sku) {
  return withOrg(user.organizationId, async (tx) => {
    const ctx = await loadPricingContext(tx, user.organizationId);
    const item = await tx.catalogItem.findUnique({
      where: { sku },
      select: { ...itemSelect, specifications: true, datasheetDocId: true },
    });
    if (!item || item.status !== 'ACTIVE') {
      throw new AppError(ErrorCode.NOT_FOUND, `Item ${sku} is not in the catalogue.`, 404);
    }
    const tiers = await loadTiers(tx, ctx, [sku]);
    return {
      item: {
        ...toCatalogItemJson(item, tiers.get(sku)),
        specifications: item.specifications,
        // The datasheet document is ingested in Phase 9.
        datasheet: item.datasheetDocId ? { documentId: item.datasheetDocId } : null,
      },
      pricing: ctx.contractVisible ? 'CONTRACT' : 'LIST',
    };
  });
}

/** Server-side price for one SKU at a quantity. */
export function quote(user, sku, quantity) {
  return withOrg(user.organizationId, async (tx) => {
    const ctx = await loadPricingContext(tx, user.organizationId);
    const order = pricedOrderToJson(await priceLines(tx, ctx, [{ sku, quantity }]));
    const [line] = order.lines;
    return { ...line, pricing: order.pricing };
  });
}
