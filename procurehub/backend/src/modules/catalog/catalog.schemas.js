import { z } from 'zod';
import { business } from '../../config/business.js';

// Query strings: treat "?category=" the same as no filter.
const blankToUndefined = (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v);
const optional = (schema) => z.preprocess(blankToUndefined, schema.optional());

export const skuSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9][A-Z0-9-]{1,19}$/, 'SKU is not valid.');

export const quantitySchema = z.coerce
  .number({ error: 'Quantity must be a number.' })
  .int('Quantity must be a whole number.')
  .min(1, 'Quantity must be at least 1.')
  .max(business.maxLineQuantity, `Quantity can be at most ${business.maxLineQuantity}.`);

const booleanString = z
  .enum(['true', 'false'], 'Use true or false.')
  .transform((v) => v === 'true');

export const searchQuerySchema = z.object({
  query: optional(z.string().trim().max(100, 'Search text is too long.')),
  category: optional(z.string().trim().max(100)),
  contractOnly: optional(booleanString),
  shipsWithinDays: optional(
    z.coerce
      .number({ error: 'Ships within must be a number of days.' })
      .int()
      .min(1, 'Ships within must be at least 1 day.')
      .max(365),
  ),
  page: z.preprocess(blankToUndefined, z.coerce.number().int().min(1).default(1)),
  size: z.preprocess(
    blankToUndefined,
    z.coerce.number().int().min(1).max(100, 'Page size can be at most 100.').default(20),
  ),
});

export const skuParamsSchema = z.object({ sku: skuSchema });

export const priceQuerySchema = z.object({ qty: quantitySchema });
