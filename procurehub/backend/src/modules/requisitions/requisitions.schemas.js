import { z } from 'zod';
import { parseIsoDate } from '../../utils/dates.js';
import { quantitySchema, skuSchema } from '../catalog/catalog.schemas.js';

const blankToUndefined = (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v);

const dateSchema = z
  .string('Enter a date.')
  .refine((v) => parseIsoDate(v) !== null, 'Enter a real date like 2026-12-16.');

const costCenterId = z.uuid('Choose a cost center.');
const deliveryLocation = z
  .string('Enter the delivery location.')
  .trim()
  .min(5, 'Enter the delivery location.')
  .max(300, 'Delivery location is too long.');
const justification = z
  .string('Explain why this is needed.')
  .trim()
  .min(10, 'Explain why this is needed (at least 10 characters).')
  .max(1000, 'Justification is too long (1,000 characters at most).');

const linesSchema = z
  .array(z.object({ sku: skuSchema, quantity: quantitySchema }))
  .min(1, 'A requisition needs at least one item.')
  .max(50, 'A requisition can have at most 50 items.')
  .refine(
    (lines) => new Set(lines.map((l) => l.sku)).size === lines.length,
    'Each item can only appear once.',
  );

/** Create from the cart: the items come from the server-side cart, never from the body. */
export const createSchema = z.object({
  costCenterId,
  deliveryLocation,
  requiredBy: dateSchema,
  justification,
});

/** Live preview while the form is being filled in: only the cost center is needed. */
export const previewSchema = z.object({
  costCenterId,
  deliveryLocation: z.preprocess(blankToUndefined, deliveryLocation.optional()),
  requiredBy: z.preprocess(blankToUndefined, dateSchema.optional()),
});

/** Edit a draft or a sent-back requisition. Lines replace the current lines. */
export const updateSchema = z
  .object({
    costCenterId: costCenterId.optional(),
    deliveryLocation: deliveryLocation.optional(),
    requiredBy: dateSchema.optional(),
    justification: justification.optional(),
    lines: linesSchema.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to change.');

export const idParamsSchema = z.object({ id: z.uuid('Requisition not found.') });

export const listQuerySchema = z.object({
  status: z.preprocess(
    blankToUndefined,
    z
      .enum(['DRAFT', 'SUBMITTED', 'CHANGES_REQUESTED', 'APPROVED', 'REJECTED', 'ORDERED'])
      .optional(),
  ),
  page: z.preprocess(blankToUndefined, z.coerce.number().int().min(1).default(1)),
  size: z.preprocess(blankToUndefined, z.coerce.number().int().min(1).max(100).default(20)),
});
