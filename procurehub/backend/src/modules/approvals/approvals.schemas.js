import { z } from 'zod';

const blankToUndefined = (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v);

export const DECISIONS = ['APPROVE', 'REJECT', 'SEND_BACK'];

/** Reject and send back need a comment, so the buyer knows why. */
export const decisionSchema = z
  .object({
    decision: z.enum(DECISIONS, 'Choose Approve, Reject or Send back.'),
    comment: z.preprocess(
      blankToUndefined,
      z.string().trim().max(1000, 'Comment is too long (1,000 characters at most).').optional(),
    ),
  })
  .superRefine((v, ctx) => {
    if (v.comment) return;
    if (v.decision === 'REJECT') {
      ctx.addIssue({
        code: 'custom',
        path: ['comment'],
        message: 'Add a comment to say why you are rejecting this requisition.',
      });
    }
    if (v.decision === 'SEND_BACK') {
      ctx.addIssue({
        code: 'custom',
        path: ['comment'],
        message: 'Add a comment to say what the buyer should change.',
      });
    }
  });

export const stepParamsSchema = z.object({ id: z.uuid('Approval not found.') });

export const inboxQuerySchema = z.object({
  status: z.preprocess(blankToUndefined, z.enum(['OPEN', 'DECIDED']).default('OPEN')),
  page: z.preprocess(blankToUndefined, z.coerce.number().int().min(1).default(1)),
  size: z.preprocess(blankToUndefined, z.coerce.number().int().min(1).max(100).default(20)),
});
