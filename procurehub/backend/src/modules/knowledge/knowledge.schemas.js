import { z } from 'zod';
import { parseIsoDate } from '../../utils/dates.js';
import { AUDIENCES } from './documentSource.js';

const blankToUndefined = (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v);

export const askSchema = z.object({
  question: z
    .string('Type a question.')
    .trim()
    .min(3, 'Type a question (at least 3 characters).')
    .max(500, 'Questions can be at most 500 characters.'),
  sessionId: z.preprocess(blankToUndefined, z.uuid('Session id is not valid.').optional()),
  filters: z
    .object({
      asOf: z.preprocess(
        blankToUndefined,
        z
          .string()
          .refine((v) => parseIsoDate(v) !== null, 'Use a date like 2026-11-25.')
          .optional(),
      ),
      documentTypes: z
        .array(
          z
            .string()
            .trim()
            .toUpperCase()
            .regex(/^[A-Z_]{3,30}$/),
        )
        .max(10)
        .optional(),
    })
    .optional(),
});

export const escalateSchema = z.object({
  question: z.string('Type the question to send.').trim().min(3).max(500),
  sessionId: z.preprocess(blankToUndefined, z.uuid().optional()),
});

export const documentParamsSchema = z.object({ id: z.uuid('Document not found.') });

/**
 * Upload form fields (multipart, so everything arrives as text). Empty fields are dropped so
 * Markdown front matter can fill them. Field names match the front matter keys.
 */
export const uploadFieldsSchema = z
  .object({
    title: z.preprocess(blankToUndefined, z.string().optional()),
    doc_type: z.preprocess(blankToUndefined, z.string().optional()),
    version: z.preprocess(blankToUndefined, z.string().optional()),
    effective_date: z.preprocess(blankToUndefined, z.string().optional()),
    expiry_date: z.preprocess(blankToUndefined, z.string().optional()),
    // "BUYER,FINANCE" or repeated fields
    audience: z.preprocess(
      (v) =>
        blankToUndefined(v) === undefined
          ? undefined
          : (Array.isArray(v) ? v : String(v).split(','))
              .map((a) => a.trim().toUpperCase())
              .filter(Boolean),
      z.array(z.enum(AUDIENCES, 'Audience must be BUYER, APPROVER or FINANCE.')).optional(),
    ),
  })
  .transform((fields) =>
    Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)),
  );

export const documentsQuerySchema = z.object({
  page: z.preprocess(blankToUndefined, z.coerce.number().int().min(1).default(1)),
  size: z.preprocess(blankToUndefined, z.coerce.number().int().min(1).max(100).default(50)),
});
