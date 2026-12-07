// Reads a knowledge document (Markdown with front matter, or PDF + metadata) into
// { meta, sections }. Shared by the seed, admin upload and reindex.
import { readFile } from 'node:fs/promises';
import { dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import matter from 'gray-matter';
import { PDFParse } from 'pdf-parse';
import { z } from 'zod';
import { markdownSections, pdfSections } from './chunker.js';

/** Paths in KnowledgeDocument.sourceFile are relative to the project root (procurehub/). */
export const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
export const resolveSource = (sourceFile) => resolve(PROJECT_ROOT, sourceFile);

export const AUDIENCES = ['BUYER', 'APPROVER', 'FINANCE', 'STAFF'];
export const SUPPORTED_EXTENSIONS = ['.md', '.markdown', '.pdf'];

const isoDate = z.preprocess(
  // YAML turns an unquoted 2026-04-01 into a Date; accept both.
  (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : v),
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2026-04-01.')
    .refine((v) => !Number.isNaN(new Date(`${v}T00:00:00Z`).getTime()), 'Use a real date.'),
);

/** Document metadata (front matter keys). organization: company code, or null for every company. */
export const metadataSchema = z
  .object({
    title: z.string().trim().min(3, 'Title is too short.').max(200),
    doc_type: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z_]{3,30}$/, 'Document type must be a word like POLICY or DATASHEET.'),
    version: z.coerce.string().trim().min(1, 'Version is required.').max(20),
    effective_date: isoDate,
    expiry_date: z.preprocess((v) => (v === '' ? null : v), isoDate.nullable().default(null)),
    organization: z.preprocess(
      (v) => (v === '' ? null : v),
      z.string().trim().nullable().default(null),
    ),
    audience: z
      .array(z.enum(AUDIENCES, 'Audience must be BUYER, APPROVER, FINANCE or STAFF.'))
      .min(1, 'Choose at least one audience.'),
  })
  .refine((m) => !m.expiry_date || m.expiry_date >= m.effective_date, {
    message: 'The expiry date must be on or after the effective date.',
    path: ['expiry_date'],
  });

/** Markdown text -> { frontMatter, sections }. */
export function readMarkdown(text) {
  const { data, content } = matter(text);
  return { frontMatter: data, sections: markdownSections(content) };
}

/** PDF bytes -> sections (one per page). */
export async function readPdf(buffer) {
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  try {
    const result = await parser.getText();
    return pdfSections(result.pages);
  } finally {
    await parser.destroy();
  }
}

/** Sections of a stored source file (for reindex). */
export async function loadSections(sourceFile) {
  const path = resolveSource(sourceFile);
  const bytes = await readFile(path);
  if (extname(path).toLowerCase() === '.pdf') return readPdf(bytes);
  return readMarkdown(bytes.toString('utf8')).sections;
}

/**
 * A file from the knowledge folder: Markdown carries its metadata as front matter;
 * a PDF has it in "<file>.pdf.json" next to it.
 */
export async function loadSeedDocument(path) {
  if (extname(path).toLowerCase() === '.pdf') {
    const meta = JSON.parse(await readFile(`${path}.json`, 'utf8'));
    return { meta: metadataSchema.parse(meta), sections: await readPdf(await readFile(path)) };
  }
  const { frontMatter, sections } = readMarkdown(await readFile(path, 'utf8'));
  return { meta: metadataSchema.parse(frontMatter), sections };
}
