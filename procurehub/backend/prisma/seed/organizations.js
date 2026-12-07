import bcrypt from 'bcryptjs';
import { business } from '../../src/config/business.js';
import { inr, ist } from './helpers.js';

export const DEMO_PASSWORD = 'Demo@1234';

export const LOCATIONS = Object.freeze({
  meridianHyderabad: 'Meridian Hyderabad office, Plot 14, IDA Uppal, Hyderabad 500039',
  meridianPune: 'Meridian Pune office, Hinjewadi Phase 1, Pune 411057',
  zenithSurat: 'Zenith Surat office, Ring Road, Surat 395002',
});

// Demo users from the design doc (section 10). Mobiles are fictional.
const MERIDIAN_USERS = [
  {
    key: 'rohan',
    name: 'Rohan Mehta',
    email: 'rohan.mehta@meridian-ind.example',
    roles: ['BUYER'],
    costCenter: 'CC-PUN-IT',
  },
  {
    key: 'meera',
    name: 'Meera Pillai',
    email: 'meera.pillai@meridian-ind.example',
    roles: ['BUYER'],
    costCenter: 'CC-HYD-OPS',
  },
  {
    key: 'suresh',
    name: 'Suresh Menon',
    email: 'suresh.menon@meridian-ind.example',
    roles: ['APPROVER'],
    title: 'DEPT_HEAD',
  },
  {
    key: 'kavita',
    name: 'Kavita Rao',
    email: 'kavita.rao@meridian-ind.example',
    roles: ['APPROVER'],
    title: 'FINANCE_CONTROLLER',
  },
  {
    key: 'neeraj',
    name: 'Neeraj Bhat',
    email: 'neeraj.bhat@meridian-ind.example',
    roles: ['FINANCE'],
  },
  {
    key: 'vikram',
    name: 'Vikram Shah',
    email: 'vikram.shah@meridian-ind.example',
    roles: ['MANAGER'],
    title: 'PROCUREMENT_MANAGER',
  },
  {
    key: 'cfo',
    name: 'Arvind Iyer',
    email: 'cfo@meridian-ind.example',
    roles: ['APPROVER'],
    title: 'CFO',
  },
  { key: 'admin', name: 'Priya Nair', email: 'admin@meridian-ind.example', roles: ['ADMIN'] },
];

const ZENITH_USERS = [
  {
    key: 'anand',
    name: 'Anand Kulkarni',
    email: 'anand.kulkarni@zenith-tex.example',
    roles: ['BUYER'],
    costCenter: 'CC-SUR-IT',
  },
];

export async function seedOrganizations(db) {
  const verifiedAt = ist('2026-04-01', '09:00');

  const meridian = await db.organization.create({
    data: {
      orgCode: 'MI-00418',
      legalName: 'Meridian Industries Private Limited',
      companyType: 'PRIVATE_LIMITED',
      gstin: '36ABCDE1234F1Z5',
      pan: 'ABCDE1234F',
      state: 'Telangana',
      address: 'Plot 14, IDA Uppal, Hyderabad, Telangana 500039',
      status: 'ACTIVE',
      verifiedAt,
      paymentTermsDays: 30,
      creditLimit: inr(5000000),
      creditAvailable: inr(3760000),
    },
  });

  const zenith = await db.organization.create({
    data: {
      orgCode: 'ZT-00207',
      legalName: 'Zenith Textiles Private Limited',
      companyType: 'PRIVATE_LIMITED',
      gstin: '24PQRCZ4821K1Z8',
      pan: 'PQRCZ4821K',
      state: 'Gujarat',
      address: 'Ring Road, Surat, Gujarat 395002',
      status: 'ACTIVE',
      verifiedAt,
      paymentTermsDays: 45,
      creditLimit: inr(3000000),
      creditAvailable: inr(3000000),
    },
  });

  // CC-PUN-IT: 50,00,000 - 31,50,000 = 18,50,000 remaining (brief).
  // CC-HYD-OPS: our choice; its spend includes PO-MI-26-00794 (15,06,000).
  const costCenterRows = [
    {
      org: meridian,
      code: 'CC-PUN-IT',
      name: 'Pune IT',
      annualBudget: inr(5000000),
      spent: inr(3150000),
    },
    {
      org: meridian,
      code: 'CC-HYD-OPS',
      name: 'Hyderabad Operations',
      annualBudget: inr(4000000),
      spent: inr(2240000),
    },
    {
      org: zenith,
      code: 'CC-SUR-IT',
      name: 'Surat IT',
      annualBudget: inr(3000000),
      spent: inr(500000),
    },
  ];
  const costCenters = {};
  for (const row of costCenterRows) {
    costCenters[row.code] = await db.costCenter.create({
      data: {
        organizationId: row.org.id,
        code: row.code,
        name: row.name,
        annualBudget: row.annualBudget,
        spent: row.spent,
      },
    });
  }

  // Same password for every demo account, so hash once.
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, business.auth.bcryptCost);
  const users = {};
  let mobile = 9000000001;
  const create = async (org, u) => {
    users[u.key] = await db.user.create({
      data: {
        organizationId: org.id,
        name: u.name,
        email: u.email,
        mobile: String(mobile++),
        passwordHash,
        roles: u.roles,
        title: u.title ?? null,
        costCenterId: u.costCenter ? costCenters[u.costCenter].id : null,
      },
    });
  };
  for (const u of MERIDIAN_USERS) await create(meridian, u);
  for (const u of ZENITH_USERS) await create(zenith, u);

  return { orgs: { meridian, zenith }, costCenters, users };
}
