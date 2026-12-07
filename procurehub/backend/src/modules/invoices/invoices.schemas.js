import { z } from 'zod';

const blankToUndefined = (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v);

export const RESOLVE_ACTIONS = ['QUERY_SUPPLIER', 'REQUEST_CREDIT_NOTE', 'ACCEPT_VARIANCE'];

export const listQuerySchema = z.object({
  // OPEN = everything not yet released.
  status: z.preprocess(
    blankToUndefined,
    z.enum(['OPEN', 'MATCHED', 'MATCHED_PARTIAL', 'ON_HOLD', 'RELEASED']).optional(),
  ),
  page: z.preprocess(blankToUndefined, z.coerce.number().int().min(1).default(1)),
  size: z.preprocess(blankToUndefined, z.coerce.number().int().min(1).max(100).default(20)),
});

export const invoiceParamsSchema = z.object({ id: z.uuid('Invoice not found.') });

export const resolveSchema = z.object({
  action: z.enum(RESOLVE_ACTIONS, 'Choose Query supplier, Request credit note or Accept variance.'),
  note: z
    .string('Add a note explaining the action.')
    .trim()
    .min(5, 'Add a note explaining the action (at least 5 characters).')
    .max(1000, 'Note is too long (1,000 characters at most).'),
});
