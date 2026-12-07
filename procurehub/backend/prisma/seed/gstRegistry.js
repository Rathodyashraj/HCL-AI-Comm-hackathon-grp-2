import { date } from './helpers.js';

// Simulated GSTIN registry. Registration (Phase 2) marks a company ACTIVE only when
// GSTIN, legal name and state all match an ACTIVE entry here. All entries are fictional.
export const GST_REGISTRY = [
  {
    gstin: '36ABCDE1234F1Z5',
    legalName: 'Meridian Industries Private Limited',
    state: 'Telangana',
    status: 'ACTIVE',
    registeredOn: date('2018-07-01'),
  },
  {
    gstin: '24PQRCZ4821K1Z8',
    legalName: 'Zenith Textiles Private Limited',
    state: 'Gujarat',
    status: 'ACTIVE',
    registeredOn: date('2019-04-01'),
  },
  // Not yet registered in ProcureHub: use these to demo registration (scenario 1).
  {
    gstin: '29AAKCA1234B1Z5',
    legalName: 'Aurora Components Private Limited',
    state: 'Karnataka',
    status: 'ACTIVE',
    registeredOn: date('2020-01-15'),
  },
  {
    gstin: '27ABCFB5678D1Z2',
    legalName: 'Bluepeak Logistics LLP',
    state: 'Maharashtra',
    status: 'ACTIVE',
    registeredOn: date('2021-09-10'),
  },
  // Cancelled registration: verification must not pass.
  {
    gstin: '33AAACO9012E1Z3',
    legalName: 'Old Mill Traders Private Limited',
    state: 'Tamil Nadu',
    status: 'CANCELLED',
    registeredOn: date('2017-07-01'),
  },
];

export async function seedGstRegistry(db) {
  await db.gstRegistryEntry.createMany({ data: GST_REGISTRY });
}
