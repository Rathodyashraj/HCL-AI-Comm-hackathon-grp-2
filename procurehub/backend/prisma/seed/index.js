// Loads the demo data into an EMPTY database (run through `npm run db:reset`).
// Uses an admin client because seeding writes every company's rows.
import { seedGstRegistry } from './gstRegistry.js';
import { seedOrganizations } from './organizations.js';
import { seedCatalog } from './catalog.js';
import { seedApprovalRules } from './approvalRules.js';
import { seedHistory } from './history.js';
import { seedKnowledge } from './knowledge.js';

export async function seed(db, log = console.log) {
  const ctx = {};

  log('  - GST registry');
  await seedGstRegistry(db);

  log('  - companies, cost centers, users');
  Object.assign(ctx, await seedOrganizations(db));

  log('  - suppliers, catalogue, contract prices');
  Object.assign(ctx, await seedCatalog(db, ctx));

  log('  - approval matrix 2026.2');
  await seedApprovalRules(db, ctx);

  log('  - order history, receipts, invoices, counters');
  await seedHistory(db, ctx);

  log('  - knowledge documents (chunk + embed)');
  Object.assign(ctx, await seedKnowledge(db, ctx, log));

  return ctx;
}
