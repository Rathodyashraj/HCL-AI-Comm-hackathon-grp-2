import { prismaAdmin } from '../../src/db/prisma.js';

/** Seeded companies, looked up with the admin client. */
export async function getSeededOrgs() {
  const [meridian, zenith] = await Promise.all([
    prismaAdmin.organization.findUniqueOrThrow({ where: { orgCode: 'MI-00418' } }),
    prismaAdmin.organization.findUniqueOrThrow({ where: { orgCode: 'ZT-00207' } }),
  ]);
  return { meridian, zenith };
}
