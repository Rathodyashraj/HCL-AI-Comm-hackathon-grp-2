import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { z } from 'zod';

// Always load backend/.env, whatever the current working directory is.
const here = dirname(fileURLToPath(import.meta.url));
config({ path: resolve(here, '../../.env'), quiet: true });

// Treat "KEY=" in .env as "not set" so defaults and optional() apply.
const blankToUndefined = (value) => (value === '' ? undefined : value);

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
});

function loadEnv() {
  const result = envSchema.safeParse(process.env);
  if (!result.success) {
    const lines = result.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid environment settings in backend/.env:\n${lines.join('\n')}`);
  }
  return Object.freeze(result.data);
}

export const env = loadEnv();
