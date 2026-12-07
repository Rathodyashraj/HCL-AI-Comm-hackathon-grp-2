import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { z } from 'zod';

// Always load backend/.env, whatever the current working directory is.
const here = dirname(fileURLToPath(import.meta.url));
config({ path: resolve(here, '../../.env'), quiet: true });

// Treat "KEY=" in .env as "not set" so defaults and optional() apply.
const blankToUndefined = (value) => (value === '' ? undefined : value);

const postgresUrl = z
  .string()
  .regex(/^postgres(ql)?:\/\//, 'must be a postgresql:// connection URL');
const optionalPostgresUrl = z.preprocess(blankToUndefined, postgresUrl.optional());

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CORS_ORIGIN: z.string().url('CORS_ORIGIN must be a full URL').default('http://localhost:5173'),
  DEMO_TODAY: z.preprocess(
    blankToUndefined,
    z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'DEMO_TODAY must look like 2026-11-25')
      .optional(),
  ),
  JWT_SECRET: z
    .string()
    .min(32, 'JWT_SECRET must be at least 32 characters (use a long random string)'),
  // AI. With AI_ENABLED=false (or no key) every AI call returns its fallback straight away.
  AI_ENABLED: z
    .preprocess(
      blankToUndefined,
      z.enum(['true', 'false'], 'AI_ENABLED must be true or false').default('true'),
    )
    .transform((v) => v === 'true'),
  GEMINI_API_KEY: z.preprocess(blankToUndefined, z.string().min(10).optional()),
  GEMINI_MODEL: z.preprocess(blankToUndefined, z.string().default('gemini-3.5-flash-lite')),
  EMBEDDING_MODEL: z.preprocess(blankToUndefined, z.string().default('Xenova/bge-small-en-v1.5')),
  MODEL_CACHE_DIR: z.preprocess(blankToUndefined, z.string().optional()),
  DATABASE_URL: postgresUrl,
  DATABASE_ADMIN_URL: postgresUrl,
  TEST_DATABASE_URL: optionalPostgresUrl,
  TEST_DATABASE_ADMIN_URL: optionalPostgresUrl,
});

const dbName = (url) => new URL(url).pathname.slice(1);

function loadEnv() {
  const result = envSchema.safeParse(process.env);
  if (!result.success) {
    const lines = result.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid environment settings in backend/.env:\n${lines.join('\n')}`);
  }
  const values = { ...result.data };

  // Tests run against their own database, never the dev one (it gets wiped).
  if (values.NODE_ENV === 'test') {
    if (!values.TEST_DATABASE_URL || !values.TEST_DATABASE_ADMIN_URL) {
      throw new Error(
        'Set TEST_DATABASE_URL and TEST_DATABASE_ADMIN_URL in backend/.env to run tests.',
      );
    }
    if (dbName(values.TEST_DATABASE_URL) === dbName(values.DATABASE_URL)) {
      throw new Error('TEST_DATABASE_URL must point to a different database than DATABASE_URL.');
    }
    values.DATABASE_URL = values.TEST_DATABASE_URL;
    values.DATABASE_ADMIN_URL = values.TEST_DATABASE_ADMIN_URL;
  }
  return Object.freeze(values);
}

export const env = loadEnv();
