import { business } from '../../src/config/business.js';
import { lineTotal, sumPaise, withGst } from '../../src/utils/money.js';
import { rematchInvoice } from '../../src/modules/invoices/invoiceMatch.js';
import { LOCATIONS } from './organizations.js';
import { addDays, addHours, date, inr, ist } from './helpers.js';

// Brief history (section 2.12):
// REQ-2026-0431 -> PO-MI-26-00794 (20 each of VL-14, CV-24, DK-C1, EL-T2 = INR 15,06,000),
// GRN-26-0211 on 16 Nov (60 units), GRN-26-0219 on 22 Nov (12 chairs), 8 chairs backordered
// (promised 28 Nov, revised 5 Dec), invoices INV-26-7731 / 7742 / 7758 on 23 / 24 / 25 Nov.
// Each invoice is run through the three-way match, which sets its status.

const ORDER_LINES = [
  {
    sku: 'VL-14',
    productName: 'Vertex Business Laptop 14',
    quantity: 20,
    unitPrice: 52700,
    listUnitPrice: 62000,
  },
  {
    sku: 'CV-24',
    productName: 'ClearView 24 Monitor',
    quantity: 20,
    unitPrice: 8900,
    listUnitPrice: 10900,
  },
  {
    sku: 'DK-C1',
    productName: 'DockPro USB-C Dock',
    quantity: 20,
    unitPrice: 7500,
    listUnitPrice: 8900,
  },
  {
    sku: 'EL-T2',
    productName: 'ErgoLite Task Chair',
    quantity: 20,
    unitPrice: 6200,
    listUnitPrice: 7400,
  },
];

const PROMISED = {
  'VL-14': '2026-11-16',
  'CV-24': '2026-11-16',
  'DK-C1': '2026-11-16',
  'EL-T2': '2026-11-28',
};

export async function seedHistory(db, { orgs, costCenters, users, suppliers }) {
  const org = orgs.meridian;
  const orgId = org.id;
  const supplier = suppliers.northstar;

  const lines = ORDER_LINES.map((l) => ({
    ...l,
    unitPrice: inr(l.unitPrice),
    listUnitPrice: inr(l.listUnitPrice),
    lineTotal: lineTotal(inr(l.unitPrice), l.quantity),
  }));
  const totals = withGst(sumPaise(lines.map((l) => l.lineTotal))); // 15,06,000 + 2,71,080

  // ---- Requisition REQ-2026-0431 (Meera, Hyderabad Operations) ----
  const submittedAt = ist('2026-11-10', '10:00');
  const step1DecidedAt = ist('2026-11-11', '11:15');
  const step2DecidedAt = ist('2026-11-13', '10:30');

  const requisition = await db.requisition.create({
    data: {
      organizationId: orgId,
      reqNo: 'REQ-2026-0431',
      requesterId: users.meera.id,
      costCenterId: costCenters['CC-HYD-OPS'].id,
      deliveryLocation: LOCATIONS.meridianHyderabad,
      requiredBy: date('2026-11-30'),
      justification: 'Workstations for 20 new operations staff joining in November.',
      status: 'ORDERED',
      subtotal: totals.subtotal,
      gst: totals.gst,
      total: totals.total,
      hasOffContract: false,
      approvalRuleVersion: business.approvalMatrixVersion,
      submissionRound: 1,
      submittedAt,
      decidedAt: step2DecidedAt,
      createdAt: ist('2026-11-09', '16:40'),
      lines: {
        create: lines.map((l, i) => ({
          organizationId: orgId,
          lineNo: i + 1,
          sku: l.sku,
          productName: l.productName,
          quantity: l.quantity,
          unitPrice: l.unitPrice,
          listUnitPrice: l.listUnitPrice,
          lineTotal: l.lineTotal,
          onContract: true,
          // Only 12 chairs were in stock when it was raised.
          shipNowQty: l.sku === 'EL-T2' ? 12 : l.quantity,
          shipLaterQty: l.sku === 'EL-T2' ? 8 : 0,
          laterDate: l.sku === 'EL-T2' ? date(PROMISED['EL-T2']) : null,
        })),
      },
      approvalSteps: {
        create: [
          {
            organizationId: orgId,
            stepNo: 1,
            approverTitle: 'DEPT_HEAD',
            approverId: users.suresh.id,
            status: 'APPROVED',
            comment: 'Approved for the November joiners.',
            openedAt: submittedAt,
            dueAt: addHours(submittedAt, business.approvalDueHours),
            remindedAt: addHours(submittedAt, business.approvalReminderHours),
            decidedAt: step1DecidedAt,
          },
          {
            organizationId: orgId,
            stepNo: 2,
            approverTitle: 'FINANCE_CONTROLLER',
            approverId: users.kavita.id,
            status: 'APPROVED',
            comment: 'Within the Hyderabad Operations budget.',
            openedAt: step1DecidedAt,
            dueAt: addHours(step1DecidedAt, business.approvalDueHours),
            remindedAt: addHours(step1DecidedAt, business.approvalReminderHours),
            decidedAt: step2DecidedAt,
          },
        ],
      },
    },
  });

  // ---- Purchase order PO-MI-26-00794 (issued on the last approval) ----
  const po = await db.purchaseOrder.create({
    data: {
      organizationId: orgId,
      poNo: 'PO-MI-26-00794',
      requisitionId: requisition.id,
      supplierId: supplier.id,
      costCenterId: costCenters['CC-HYD-OPS'].id,
      deliveryLocation: LOCATIONS.meridianHyderabad,
      status: 'PARTLY_RECEIVED',
      issuedAt: step2DecidedAt,
      paymentTermsDays: org.paymentTermsDays,
      subtotal: totals.subtotal,
      gst: totals.gst,
      total: totals.total,
      lines: {
        create: lines.map((l, i) => ({
          organizationId: orgId,
          lineNo: i + 1,
          sku: l.sku,
          productName: l.productName,
          qtyOrdered: l.quantity,
          qtyReceived: l.sku === 'EL-T2' ? 12 : l.quantity,
          unitPrice: l.unitPrice,
          lineTotal: l.lineTotal,
          promisedDate: date(PROMISED[l.sku]),
          revisedDate: l.sku === 'EL-T2' ? date('2026-12-05') : null,
        })),
      },
    },
    include: { lines: true },
  });
  const poLine = Object.fromEntries(po.lines.map((l) => [l.sku, l]));

  // ---- Goods receipts ----
  await db.goodsReceipt.create({
    data: {
      organizationId: orgId,
      grnNo: 'GRN-26-0211',
      purchaseOrderId: po.id,
      receivedAt: ist('2026-11-16', '15:00'),
      receivedById: users.meera.id,
      note: 'Laptops, monitors and docks received in full.',
      lines: {
        create: ['VL-14', 'CV-24', 'DK-C1'].map((sku) => ({
          organizationId: orgId,
          purchaseOrderLineId: poLine[sku].id,
          qtyReceived: 20,
          qtyDamaged: 0,
        })),
      },
    },
  });
  await db.goodsReceipt.create({
    data: {
      organizationId: orgId,
      grnNo: 'GRN-26-0219',
      purchaseOrderId: po.id,
      receivedAt: ist('2026-11-22', '12:30'),
      receivedById: users.meera.id,
      note: '12 of 20 chairs received; 8 backordered.',
      lines: {
        create: [
          {
            organizationId: orgId,
            purchaseOrderLineId: poLine['EL-T2'].id,
            qtyReceived: 12,
            qtyDamaged: 0,
          },
        ],
      },
    },
  });

  // ---- Supplier invoices (due date = issue date + payment terms) ----
  const invoices = [
    {
      invoiceNo: 'INV-26-7731',
      issueDate: '2026-11-23',
      lines: [
        ['VL-14', 20, 52700],
        ['CV-24', 20, 8900],
      ],
    },
    { invoiceNo: 'INV-26-7742', issueDate: '2026-11-24', lines: [['DK-C1', 20, 7650]] }, // billed above PO price
    { invoiceNo: 'INV-26-7758', issueDate: '2026-11-25', lines: [['EL-T2', 12, 6200]] },
  ];
  for (const inv of invoices) {
    const invLines = inv.lines.map(([sku, quantity, unitPrice]) => ({
      organizationId: orgId,
      purchaseOrderLineId: poLine[sku].id,
      sku,
      quantity,
      unitPrice: inr(unitPrice),
      lineTotal: lineTotal(inr(unitPrice), quantity),
    }));
    const t = withGst(sumPaise(invLines.map((l) => l.lineTotal)));
    const issueDate = date(inv.issueDate);
    const created = await db.invoice.create({
      data: {
        organizationId: orgId,
        invoiceNo: inv.invoiceNo,
        purchaseOrderId: po.id,
        supplierId: supplier.id,
        issueDate,
        dueDate: addDays(issueDate, org.paymentTermsDays),
        subtotal: t.subtotal,
        gst: t.gst,
        amount: t.total,
        status: 'PENDING_MATCH',
        lines: { create: invLines },
      },
    });
    // The three-way match sets MATCHED / ON_HOLD / MATCHED_PARTIAL from the PO and receipts.
    await rematchInvoice(db, created.id);
  }

  // ---- Audit trail for the history, so the PO timeline has events ----
  const audit = (actorId, action, entity, entityId, at, details) => ({
    organizationId: orgId,
    actorId,
    action,
    entity,
    entityId,
    at,
    details,
  });
  await db.auditLog.createMany({
    data: [
      audit(users.meera.id, 'REQUISITION_SUBMITTED', 'Requisition', requisition.id, submittedAt, {
        reqNo: 'REQ-2026-0431',
      }),
      audit(users.suresh.id, 'APPROVAL_APPROVED', 'Requisition', requisition.id, step1DecidedAt, {
        stepNo: 1,
        title: 'DEPT_HEAD',
      }),
      audit(users.kavita.id, 'APPROVAL_APPROVED', 'Requisition', requisition.id, step2DecidedAt, {
        stepNo: 2,
        title: 'FINANCE_CONTROLLER',
      }),
      audit(null, 'PO_ISSUED', 'PurchaseOrder', po.id, step2DecidedAt, { poNo: 'PO-MI-26-00794' }),
      audit(users.meera.id, 'GOODS_RECEIVED', 'PurchaseOrder', po.id, ist('2026-11-16', '15:00'), {
        grnNo: 'GRN-26-0211',
        units: 60,
      }),
      audit(users.meera.id, 'GOODS_RECEIVED', 'PurchaseOrder', po.id, ist('2026-11-22', '12:30'), {
        grnNo: 'GRN-26-0219',
        units: 12,
      }),
    ],
  });

  // ---- Document number counters: next REQ is REQ-2026-0457 ----
  await db.counter.createMany({
    data: [
      { organizationId: orgId, key: 'REQ', year: 2026, nextValue: 457 },
      { organizationId: orgId, key: 'PO', year: 2026, nextValue: 795 },
      { organizationId: orgId, key: 'GRN', year: 2026, nextValue: 220 },
      { organizationId: orgs.zenith.id, key: 'REQ', year: 2026, nextValue: 1 },
      { organizationId: orgs.zenith.id, key: 'PO', year: 2026, nextValue: 1 },
      { organizationId: orgs.zenith.id, key: 'GRN', year: 2026, nextValue: 1 },
    ],
  });
}
