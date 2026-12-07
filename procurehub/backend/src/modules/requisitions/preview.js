// Everything a buyer (and later an approver) sees before submitting: fresh prices, budget
// before and after, approval route, split deliveries, duplicate warning. All computed here
// on the server from the database; nothing comes from the client except SKUs and quantities.
import { business } from '../../config/business.js';
import { AppError, ErrorCode } from '../../utils/errors.js';
import { formatDay, toIsoDate } from '../../utils/dates.js';
import { paiseToNumber } from '../../utils/money.js';
import { priceLines, pricedOrderToJson } from '../catalog/priceBook.js';
import { approvalRoute, TITLE_LABELS } from './approvalRoute.js';
import { budgetExceededMessage, checkBudget } from './budget.js';
import { findDuplicateOrders } from './duplicates.js';
import { splitDelivery } from './splitDelivery.js';

/**
 * @param ctx   pricing context from loadPricingContext (organization, day)
 * @param input { lines: [{sku, quantity}], costCenterId, deliveryLocation?, requiredBy?: Date }
 */
export async function buildPreview(tx, ctx, { lines, costCenterId, deliveryLocation, requiredBy }) {
  const priced = await priceLines(tx, ctx, lines);

  const costCenter = await tx.costCenter.findFirst({
    where: { id: costCenterId, organizationId: ctx.organizationId },
  });
  if (!costCenter) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      'Choose one of your company cost centers.',
      400,
      [{ field: 'costCenterId', message: 'Choose one of your company cost centers.' }],
    );
  }

  const budget = checkBudget({
    annualBudget: costCenter.annualBudget,
    spent: costCenter.spent,
    amount: priced.subtotal,
  });

  const rules = await tx.approvalRule.findMany({
    where: { organizationId: ctx.organizationId, active: true },
    orderBy: { minValue: 'asc' },
  });
  const route = approvalRoute({
    rules,
    subtotal: priced.subtotal,
    hasOffContract: priced.hasOffContract,
    withinBudget: budget.withinBudget,
    offContractTitle: business.offContractApproverTitle,
  });

  const splits = priced.lines.map((l) =>
    splitDelivery({
      quantity: l.quantity,
      stock: l.stock,
      leadTimeDays: l.leadTimeDays,
      today: ctx.day,
      requiredBy,
    }),
  );

  const duplicates = deliveryLocation
    ? await findDuplicateOrders(tx, {
        organizationId: ctx.organizationId,
        deliveryLocation,
        lines,
        today: ctx.day,
      })
    : [];

  const warnings = [];
  priced.lines.forEach((l, i) => {
    const s = splits[i];
    if (s.shipLaterQty === 0) return;
    let text =
      s.shipNowQty > 0
        ? `Only ${s.shipNowQty} of ${l.name} in stock: ${s.shipNowQty} ship now, ${s.shipLaterQty} on ${formatDay(s.laterDate)}.`
        : `${l.name} is out of stock: all ${s.shipLaterQty} ship on ${formatDay(s.laterDate)}.`;
    if (s.lateForRequiredBy)
      text += ` That is after your required-by date of ${formatDay(requiredBy)}.`;
    warnings.push({ type: 'SPLIT_DELIVERY', sku: l.sku, message: text });
  });
  for (const d of duplicates) {
    warnings.push({
      type: 'DUPLICATE_ORDER',
      poNo: d.poNo,
      message: `${d.poNo} (${formatDay(d.issuedAt)}) has the same items, quantities and delivery location. Check this is not a duplicate order.`,
    });
  }
  if (priced.hasOffContract) {
    warnings.push({
      type: 'OFF_CONTRACT',
      message:
        'Some items are not on your contract. They are bought at list price and need Procurement manager approval.',
    });
  }

  const blockers = [];
  if (!budget.withinBudget) {
    blockers.push({
      code: ErrorCode.BUDGET_EXCEEDED,
      message: budgetExceededMessage({
        amount: priced.subtotal,
        remaining: budget.remaining,
        costCenterCode: costCenter.code,
      }),
    });
  }
  if (requiredBy && requiredBy < ctx.day) {
    blockers.push({
      code: ErrorCode.VALIDATION_ERROR,
      message: `The required-by date ${formatDay(requiredBy)} has passed. Choose a later date.`,
    });
  }

  return { priced, splits, costCenter, budget, route, duplicates, warnings, blockers };
}

/** Preview as JSON (money as integer paise, dates as YYYY-MM-DD). */
export function previewToJson(p) {
  const order = pricedOrderToJson(p.priced);
  const n = paiseToNumber;
  return {
    lines: order.lines.map((line, i) => ({
      ...line,
      shipNowQty: p.splits[i].shipNowQty,
      shipLaterQty: p.splits[i].shipLaterQty,
      laterDate: toIsoDate(p.splits[i].laterDate),
      lateForRequiredBy: p.splits[i].lateForRequiredBy,
    })),
    subtotal: order.subtotal,
    gst: order.gst,
    total: order.total,
    listSubtotal: order.listSubtotal,
    savings: order.savings,
    hasOffContract: order.hasOffContract,
    budget: {
      costCenter: { id: p.costCenter.id, code: p.costCenter.code, name: p.costCenter.name },
      annualBudget: n(p.costCenter.annualBudget),
      spent: n(p.costCenter.spent),
      remaining: n(p.budget.remaining),
      after: n(p.budget.after),
      withinBudget: p.budget.withinBudget,
    },
    route: {
      version: p.route.version,
      autoApprove: p.route.autoApprove,
      steps: p.route.steps.map((title, i) => ({
        stepNo: i + 1,
        title,
        label: TITLE_LABELS[title] ?? title,
      })),
    },
    duplicates: p.duplicates.map((d) => ({ poNo: d.poNo, issuedAt: d.issuedAt.toISOString() })),
    warnings: p.warnings,
    blockers: p.blockers,
    canSubmit: p.blockers.length === 0,
  };
}
