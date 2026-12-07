// Loads catalogue items and the caller's contract tiers, then prices them with the pure rules.
// Shared by catalog, cart and (Phase 4) requisitions, so everything prices the same way.
// Always called with a withOrg transaction (tx), so row-level security limits contract prices
// to the caller's company; organizationId is also filtered explicitly as a second lock.
import { paiseToNumber } from '../../utils/money.js';
import { today } from '../../utils/dates.js';
import { AppError, ErrorCode } from '../../utils/errors.js';
import { priceOrder, tierRanges } from './pricing.js';
import { availability, stockStatus } from './stock.js';

/** Prisma filter: contract rows valid on a given day (validTo null = open-ended). */
export const validOn = (day) => ({
  AND: [{ validFrom: { lte: day } }, { OR: [{ validTo: null }, { validTo: { gte: day } }] }],
});

/**
 * Who is pricing, and how. A company that is not ACTIVE (pending verification)
 * sees list prices only.
 */
export async function loadPricingContext(tx, organizationId) {
  const org = await tx.organization.findUniqueOrThrow({
    where: { id: organizationId },
    select: { id: true, status: true, paymentTermsDays: true },
  });
  return {
    organizationId: org.id,
    contractVisible: org.status === 'ACTIVE',
    paymentTermsDays: org.paymentTermsDays,
    day: today(),
  };
}

/** Map sku -> [{ minQty, unitPrice }] of valid contract tiers (empty for pending companies). */
export async function loadTiers(tx, ctx, skus) {
  const tiers = new Map(skus.map((sku) => [sku, []]));
  if (!ctx.contractVisible || skus.length === 0) return tiers;
  const rows = await tx.contractPrice.findMany({
    where: { organizationId: ctx.organizationId, sku: { in: skus }, ...validOn(ctx.day) },
    select: { sku: true, minQty: true, unitPrice: true },
    orderBy: [{ sku: 'asc' }, { minQty: 'asc' }],
  });
  for (const row of rows) tiers.get(row.sku).push({ minQty: row.minQty, unitPrice: row.unitPrice });
  return tiers;
}

export const itemSelect = {
  sku: true,
  name: true,
  category: true,
  description: true,
  unit: true,
  listPrice: true,
  stock: true,
  leadTimeDays: true,
  status: true,
  supplierId: true,
  supplier: { select: { name: true } },
};

/** Catalogue item for API responses (money as integer paise). */
export function toCatalogItemJson(item, tiers) {
  const ranges = tierRanges(tiers);
  return {
    sku: item.sku,
    name: item.name,
    category: item.category,
    description: item.description,
    unit: item.unit,
    listPrice: paiseToNumber(item.listPrice),
    stock: item.stock,
    stockStatus: stockStatus(item.stock),
    leadTimeDays: item.leadTimeDays,
    supplier: item.supplier?.name ?? null,
    onContract: ranges.length > 0,
    tiers: ranges.map((r) => ({
      minQty: r.minQty,
      maxQty: r.maxQty,
      unitPrice: paiseToNumber(r.unitPrice),
    })),
  };
}

/**
 * Prices order lines [{ sku, quantity }] fresh from the database.
 * Throws 404 for an unknown or discontinued SKU.
 * Returns BigInt money; use pricedOrderToJson() for responses.
 */
export async function priceLines(tx, ctx, lines) {
  const skus = [...new Set(lines.map((l) => l.sku))];
  const items = await tx.catalogItem.findMany({ where: { sku: { in: skus } }, select: itemSelect });
  const bySku = new Map(items.map((i) => [i.sku, i]));
  for (const sku of skus) {
    if (bySku.get(sku)?.status !== 'ACTIVE') {
      throw new AppError(ErrorCode.NOT_FOUND, `Item ${sku} is not in the catalogue.`, 404);
    }
  }
  const tiers = await loadTiers(tx, ctx, skus);

  const order = priceOrder(
    lines.map((l) => {
      const item = bySku.get(l.sku);
      return {
        sku: item.sku,
        name: item.name,
        category: item.category,
        unit: item.unit,
        supplierId: item.supplierId,
        supplier: item.supplier?.name ?? null,
        stock: item.stock,
        stockStatus: stockStatus(item.stock),
        leadTimeDays: item.leadTimeDays,
        ...availability(item.stock, l.quantity),
        tiers: tiers.get(l.sku),
        listPrice: item.listPrice,
        quantity: l.quantity,
      };
    }),
  );
  return { ...order, contractVisible: ctx.contractVisible };
}

/** A priced order with every BigInt converted to integer paise numbers. */
export function pricedOrderToJson(order) {
  const n = paiseToNumber;
  return {
    lines: order.lines.map((l) => ({
      sku: l.sku,
      name: l.name,
      category: l.category,
      unit: l.unit,
      supplier: l.supplier,
      quantity: l.quantity,
      unitPrice: n(l.unitPrice),
      lineTotal: n(l.lineTotal),
      listUnitPrice: n(l.listUnitPrice),
      listLineTotal: n(l.listLineTotal),
      onContract: l.onContract,
      appliedMinQty: l.appliedMinQty,
      tiers: l.tiers.map((t) => ({ ...t, unitPrice: n(t.unitPrice) })),
      stock: l.stock,
      stockStatus: l.stockStatus,
      leadTimeDays: l.leadTimeDays,
      availableNow: l.availableNow,
      shortBy: l.shortBy,
    })),
    subtotal: n(order.subtotal),
    gst: n(order.gst),
    total: n(order.total),
    listSubtotal: n(order.listSubtotal),
    savings: n(order.savings),
    hasOffContract: order.hasOffContract,
    pricing: order.contractVisible ? 'CONTRACT' : 'LIST',
  };
}
