// Admin > Documents: list, upload (Markdown or PDF with metadata) and re-index.
// A company admin manages their own company's documents. Shared documents (for every company)
// are maintained by ProcureHub and can be listed but not changed. Staff-only documents are
// never shown to company users.
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { extname, join, relative } from 'node:path';
import { withOrg } from '../../db/withOrg.js';
import { audit } from '../../utils/audit.js';
import { toIsoDate, today } from '../../utils/dates.js';
import { AppError, ErrorCode } from '../../utils/errors.js';
import {
  metadataSchema,
  PROJECT_ROOT,
  loadSections,
  readMarkdown,
  readPdf,
} from './documentSource.js';
import { documentData, markFailed, prepareChunks, saveChunks } from './ingest.js';

const UPLOAD_DIR = join(PROJECT_ROOT, 'backend/storage/knowledge');
const notFound = () => new AppError(ErrorCode.NOT_FOUND, 'Document not found.', 404);

/** In force / expired / not yet effective / superseded by a newer version (pure). */
export function lifecycle(doc, all, day) {
  if (doc.effectiveDate > day) return 'SCHEDULED';
  if (doc.expiryDate && doc.expiryDate < day) return 'EXPIRED';
  const newer = all.some(
    (other) =>
      other.id !== doc.id &&
      other.title === doc.title &&
      other.organizationId === doc.organizationId &&
      other.status === 'APPROVED' &&
      other.effectiveDate > doc.effectiveDate &&
      other.effectiveDate <= day &&
      (!other.expiryDate || other.expiryDate >= day),
  );
  return newer ? 'SUPERSEDED' : 'IN_FORCE';
}

const toJson = (doc, all, day, user) => ({
  id: doc.id,
  title: doc.title,
  docType: doc.docType,
  version: doc.version,
  effectiveDate: toIsoDate(doc.effectiveDate),
  expiryDate: toIsoDate(doc.expiryDate),
  audience: doc.audience,
  scope: doc.organizationId ? 'COMPANY' : 'SHARED',
  status: doc.status,
  lifecycle: lifecycle(doc, all, day),
  indexStatus: doc.indexStatus,
  indexedAt: doc.indexedAt?.toISOString() ?? null,
  indexError: doc.indexError,
  chunkCount: doc._count.chunks,
  sourceFile: doc.sourceFile.split('/').at(-1),
  canReindex: doc.organizationId === user.organizationId,
});

const visibleWhere = { NOT: { audience: { equals: ['STAFF'] } } };

export function list(user, { page = 1, size = 50 } = {}) {
  return withOrg(user.organizationId, async (tx) => {
    // The lifecycle (superseded / expired) needs every version, so page after labelling.
    const docs = await tx.knowledgeDocument.findMany({
      where: visibleWhere,
      include: { _count: { select: { chunks: true } } },
      orderBy: [{ title: 'asc' }, { effectiveDate: 'desc' }],
    });
    const day = today();
    const items = docs.slice((page - 1) * size, page * size).map((d) => toJson(d, docs, day, user));
    return {
      items,
      page,
      size,
      total: docs.length,
      totalPages: Math.ceil(docs.length / size),
      asOf: toIsoDate(day),
    };
  });
}

async function getOne(tx, user, id) {
  const doc = await tx.knowledgeDocument.findFirst({
    where: { id, ...visibleWhere },
    include: { _count: { select: { chunks: true } } },
  });
  if (!doc) throw notFound();
  return doc;
}

async function reply(tx, user, id) {
  const all = await tx.knowledgeDocument.findMany({ where: visibleWhere });
  return toJson(await getOne(tx, user, id), all, today(), user);
}

/**
 * Uploads a Markdown or PDF document for the admin's own company and indexes it.
 * Metadata comes from the form; for Markdown, front matter fills any field the form leaves out.
 * If indexing fails the document is still saved (FAILED) so it can be re-indexed.
 */
export async function upload(user, file, fields) {
  const ext = extname(file.originalname).toLowerCase();
  let sections;
  let frontMatter = {};
  try {
    if (ext === '.pdf') {
      sections = await readPdf(file.buffer);
    } else {
      ({ frontMatter, sections } = readMarkdown(file.buffer.toString('utf8')));
    }
  } catch {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      'The file could not be read. Upload a valid Markdown or PDF file.',
      400,
    );
  }

  const parsed = metadataSchema.safeParse({ ...frontMatter, ...fields, organization: null });
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => ({
      field: i.path.join('.'),
      message: i.message,
    }));
    throw new AppError(ErrorCode.VALIDATION_ERROR, details[0].message, 400, details);
  }
  const meta = parsed.data;
  if (meta.audience.includes('STAFF')) {
    throw new AppError(ErrorCode.VALIDATION_ERROR, 'Company documents cannot be staff-only.', 400, [
      { field: 'audience', message: 'Choose Buyer, Approver or Finance.' },
    ]);
  }

  // Keep the original so the document can be re-indexed later.
  await mkdir(UPLOAD_DIR, { recursive: true });
  const stored = join(UPLOAD_DIR, `${randomUUID()}${ext}`);
  await writeFile(stored, file.buffer);
  const sourceFile = relative(PROJECT_ROOT, stored).split('\\').join('/');

  let prepared = null;
  let indexError = null;
  try {
    prepared = await prepareChunks(meta.title, sections);
  } catch (err) {
    indexError = err;
  }

  return withOrg(user.organizationId, async (tx) => {
    const doc = await tx.knowledgeDocument.create({
      data: documentData(meta, { organizationId: user.organizationId, sourceFile }),
    });
    if (prepared) await saveChunks(tx, doc, prepared);
    else await markFailed(tx, doc.id, indexError);
    await audit(tx, {
      organizationId: user.organizationId,
      actorId: user.id,
      action: 'KNOWLEDGE_DOCUMENT_UPLOADED',
      entity: 'KnowledgeDocument',
      entityId: doc.id,
      details: { title: meta.title, version: meta.version, indexed: Boolean(prepared) },
    });
    return reply(tx, user, doc.id);
  });
}

/** Deletes and rebuilds the chunks of one of the company's own documents. */
export async function reindex(user, id) {
  const doc = await withOrg(user.organizationId, (tx) => getOne(tx, user, id));
  if (doc.organizationId !== user.organizationId) {
    throw new AppError(
      ErrorCode.FORBIDDEN,
      'Shared documents are maintained by ProcureHub. You can re-index your company documents only.',
      403,
    );
  }

  let prepared = null;
  let indexError = null;
  try {
    prepared = await prepareChunks(doc.title, await loadSections(doc.sourceFile));
  } catch (err) {
    indexError = err;
  }

  return withOrg(user.organizationId, async (tx) => {
    if (prepared) await saveChunks(tx, doc, prepared);
    else await markFailed(tx, doc.id, indexError);
    await audit(tx, {
      organizationId: user.organizationId,
      actorId: user.id,
      action: 'KNOWLEDGE_DOCUMENT_REINDEXED',
      entity: 'KnowledgeDocument',
      entityId: doc.id,
      details: { title: doc.title, version: doc.version, indexed: Boolean(prepared) },
    });
    return reply(tx, user, doc.id);
  });
}
