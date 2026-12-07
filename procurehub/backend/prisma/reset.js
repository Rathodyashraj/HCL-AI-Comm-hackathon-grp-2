// npm run db:reset
// Wipes the database and rebuilds it: create DB if missing -> drop schema -> extensions + app role
// -> Prisma migrations -> grants and row-level security -> seed data.
// Safe to run again and again. Tests call resetDatabase() on the test database.
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { PrismaClient } from '@prisma/client';
import { env } from '../src/config/env.js';
import { seed } from './seed/index.js';

const here = dirname(fileURLToPath(import.meta.url));
const backendDir = join(here, '..');
const APP_ROLE = 'procurehub_app';

const dbNameOf = (url) => decodeURIComponent(new URL(url).pathname.slice(1));

async function withClient(url, fn) {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

async function runSqlFile(client, fileName) {
  await client.query(await readFile(join(here, 'sql', fileName), 'utf8'));
}

/** Creates the database through the server's "postgres" database if it does not exist yet. */
async function ensureDatabase(adminUrl) {
  const name = dbNameOf(adminUrl);
  const maintenance = new URL(adminUrl);
  maintenance.pathname = '/postgres';
  await withClient(maintenance.toString(), async (client) => {
    const { rowCount } = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
    if (rowCount === 0) await client.query(`CREATE DATABASE ${client.escapeIdentifier(name)}`);
  });
}

function runPrismaMigrateDeploy(appUrl, adminUrl) {
  const prismaCli = createRequire(import.meta.url).resolve('prisma/build/index.js');
  const result = spawnSync(process.execPath, [prismaCli, 'migrate', 'deploy'], {
    cwd: backendDir,
    env: { ...process.env, DATABASE_URL: appUrl, DATABASE_ADMIN_URL: adminUrl },
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    throw new Error(`prisma migrate deploy failed:\n${result.stdout}\n${result.stderr}`);
  }
}

export async function resetDatabase({
  appUrl = env.DATABASE_URL,
  adminUrl = env.DATABASE_ADMIN_URL,
  log = console.log,
} = {}) {
  const app = new URL(appUrl);
  if (decodeURIComponent(app.username) !== APP_ROLE) {
    throw new Error(`DATABASE_URL must connect as the "${APP_ROLE}" role.`);
  }
  const appPassword = decodeURIComponent(app.password);
  if (!appPassword) throw new Error('DATABASE_URL must include a password for the app role.');
  const dbName = dbNameOf(adminUrl);
  if (dbNameOf(appUrl) !== dbName) {
    throw new Error('DATABASE_URL and DATABASE_ADMIN_URL must point to the same database.');
  }

  log(`Resetting database "${dbName}"`);
  log('1/5 Creating the database if needed');
  await ensureDatabase(adminUrl);

  log('2/5 Dropping all tables, adding pgvector and the app role');
  await withClient(adminUrl, async (client) => {
    await client.query('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;');
    await runSqlFile(client, '001_extensions.sql');
    await client.query(
      `ALTER ROLE ${APP_ROLE} LOGIN PASSWORD ${client.escapeLiteral(appPassword)}`,
    );
    await client.query(
      `GRANT CONNECT ON DATABASE ${client.escapeIdentifier(dbName)} TO ${APP_ROLE}`,
    );
  });

  log('3/5 Applying Prisma migrations');
  runPrismaMigrateDeploy(appUrl, adminUrl);

  log('4/5 Applying grants and row-level security');
  await withClient(adminUrl, (client) => runSqlFile(client, '002_rls.sql'));

  log('5/5 Seeding demo data');
  const db = new PrismaClient({ datasourceUrl: adminUrl });
  try {
    await seed(db, log);
  } finally {
    await db.$disconnect();
  }
  log('Done.');
}

// Run directly: node prisma/reset.js
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  resetDatabase()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(`\ndb:reset failed: ${err.message}`);
      process.exit(1);
    });
}
