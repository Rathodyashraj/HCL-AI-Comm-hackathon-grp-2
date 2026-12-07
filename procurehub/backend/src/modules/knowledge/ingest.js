// Indexing: chunk -> embed "title > section: text" -> store chunks with their vectors.
// Embedding is done before any database transaction (the first model load can take seconds);
// the database writes are then quick and atomic.
import { business } from '../../config/business.js';
import { embed, toPgVector } from '../../ai/embeddings.js';
import { chunkSections, embeddingText } from './chunker.js';

const { chunkTokens, overlapTokens } = business.ai.retrieval;

/** Chunks and their embeddings for a document (no database). Throws if there is no text. */
export async function prepareChunks(title, sections) {
  const chunks = chunkSections(sections, { maxTokens: chunkTokens, overlapTokens });
  if (chunks.length === 0) throw new Error('The document has no text that can be indexed.');
  const vectors = await embed(chunks.map((c) => embeddingText(title, c)));
  return chunks.map((c, i) => ({ ...c, vector: vectors[i] }));
}

/**
 * Replaces a document's chunks and marks it INDEXED. `db` is a transaction (withOrg tx)
 * or the admin client in the seed. Prisma cannot write vector columns, so this uses SQL.
 */
export async function saveChunks(db, document, chunks) {
  await db.$executeRaw`DELETE FROM document_chunks WHERE document_id = ${document.id}::uuid`;
  for (const c of chunks) {
    await db.$executeRaw`
      INSERT INTO document_chunks
        (id, organization_id, document_id, chunk_no, section, chunk_text, token_count, embedding)
      VALUES
        (gen_random_uuid(), ${document.organizationId}::uuid, ${document.id}::uuid, ${c.chunkNo},
         ${c.section}, ${c.text}, ${c.tokenCount}, ${toPgVector(c.vector)}::vector)`;
  }
  return db.knowledgeDocument.update({
    where: { id: document.id },
    data: { indexStatus: 'INDEXED', indexedAt: new Date(), indexError: null },
  });
}

/** Marks a document as failed to index, with a short reason for the admin screen. */
export function markFailed(db, documentId, err) {
  return db.knowledgeDocument.update({
    where: { id: documentId },
    data: { indexStatus: 'FAILED', indexError: String(err?.message ?? err).slice(0, 500) },
  });
}

/** KnowledgeDocument data from validated metadata. */
export const documentData = (meta, { organizationId, sourceFile }) => ({
  organizationId,
  title: meta.title,
  docType: meta.doc_type,
  version: meta.version,
  effectiveDate: new Date(`${meta.effective_date}T00:00:00Z`),
  expiryDate: meta.expiry_date ? new Date(`${meta.expiry_date}T00:00:00Z`) : null,
  audience: meta.audience,
  status: 'APPROVED',
  sourceFile,
  indexStatus: 'PENDING',
});
