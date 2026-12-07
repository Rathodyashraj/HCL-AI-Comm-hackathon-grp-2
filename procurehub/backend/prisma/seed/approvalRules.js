import { business } from '../../src/config/business.js';
import { inr } from './helpers.js';

// Approval matrix version 2026.2. Values exclude GST and are inclusive, in paise.
// Auto-approval also needs every line on contract and the order within budget (Phase 4).
// Any off-contract line adds the Procurement manager (business.offContractApproverTitle).
const MATRIX = [
  { minValue: 0n, maxValue: inr(50000), approverTitles: [], autoApprove: true },
  { minValue: inr(50000) + 1n, maxValue: inr(500000), approverTitles: ['DEPT_HEAD'] },
  {
    minValue: inr(500000) + 1n,
    maxValue: inr(2500000),
    approverTitles: ['DEPT_HEAD', 'FINANCE_CONTROLLER'],
  },
  {
    minValue: inr(2500000) + 1n,
    maxValue: null,
    approverTitles: ['DEPT_HEAD', 'FINANCE_CONTROLLER', 'CFO'],
  },
];

export async function seedApprovalRules(db, { orgs }) {
  // Both companies use the same matrix in the demo.
  const data = Object.values(orgs).flatMap((org) =>
    MATRIX.map((rule) => ({
      organizationId: org.id,
      version: business.approvalMatrixVersion,
      autoApprove: false,
      active: true,
      ...rule,
    })),
  );
  await db.approvalRule.createMany({ data });
}
