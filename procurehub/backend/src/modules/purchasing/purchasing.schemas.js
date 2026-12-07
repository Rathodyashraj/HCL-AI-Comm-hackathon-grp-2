import { z } from 'zod';

const blankToUndefined = (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v);

export const poParamsSchema = z.object({ id: z.uuid('Purchase order not found.') });

export const poListQuerySchema = z.object({
  status: z.preprocess(
    blankToUndefined,
    z.enum(['ISSUED', 'PARTLY_RECEIVED', 'RECEIVED', 'CLOSED', 'CANCELED']).optional(),
  ),
  page: z.preprocess(blankToUndefined, z.coerce.number().int().min(1).default(1)),
  size: z.preprocess(blankToUndefined, z.coerce.number().int().min(1).max(100).default(20)),
});

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a date like 2026-12-05.')
  .refine((v) => !Number.isNaN(new Date(`${v}T00:00:00Z`).getTime()), 'Enter a real date.');

const units = (label) =>
  z.coerce
    .number({ error: `${label} must be a number.` })
    .int(`${label} must be a whole number.`)
    .min(0, `${label} cannot be negative.`)
    .max(10000, `${label} can be at most 10000.`);

/** Goods receipt: per PO line, units received now and how many of them are damaged. */
export const receiptSchema = z
  .object({
    lines: z
      .array(
        z.object({
          poLineId: z.uuid('A line does not belong to this purchase order.'),
          qtyReceived: units('Received'),
          qtyDamaged: units('Damaged').default(0),
          // The supplier's new date for units still to come (optional).
          revisedDate: z.preprocess(blankToUndefined, isoDate.optional()),
        }),
      )
      .min(1, 'Enter what was received.')
      .max(100),
    note: z.preprocess(
      blankToUndefined,
      z.string().trim().max(500, 'Note is too long.').optional(),
    ),
  })
  .superRefine((body, ctx) => {
    if (new Set(body.lines.map((l) => l.poLineId)).size !== body.lines.length) {
      ctx.addIssue({ code: 'custom', path: ['lines'], message: 'Each line can only appear once.' });
    }
    if (!body.lines.some((l) => l.qtyReceived > 0)) {
      ctx.addIssue({
        code: 'custom',
        path: ['lines'],
        message: 'Enter a received quantity for at least one line.',
      });
    }
    body.lines.forEach((l, i) => {
      if (l.qtyDamaged > l.qtyReceived) {
        ctx.addIssue({
          code: 'custom',
          path: ['lines', i, 'qtyDamaged'],
          message: 'Damaged units cannot be more than the units received.',
        });
      }
    });
  });
