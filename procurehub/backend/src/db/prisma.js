import { PrismaClient } from '@prisma/client';
import { env } from '../config/env.js';

/**
 * App client: connects as procurehub_app, so Postgres row-level security applies.
 * Use it through withOrg() for every business query.
 */
export const prisma = new PrismaClient({ datasourceUrl: env.DATABASE_URL });

/**
 * Admin client: connects as the owner/superuser and bypasses row-level security.
 * Use ONLY in auth (sign-in lookup, registration), seed and cron jobs.
 */
export const prismaAdmin = new PrismaClient({ datasourceUrl: env.DATABASE_ADMIN_URL });

export async function disconnectAll() {
  await Promise.all([prisma.$disconnect(), prismaAdmin.$disconnect()]);
}
