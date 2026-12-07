// Retrieval for AI-B: one SQL query that FIRST filters to the documents the caller may see,
// THEN ranks their chunks by cosine similarity (pgvector). Another company's terms, staff-only
// documents, drafts, expired or not-yet-effective versions can never reach the model.
import { Prisma } from '@prisma/client';
import { toPgVector } from '../../ai/embeddings.js';

/**
 * Audiences a signed-in user belongs to. Company users never get STAFF.
 * Admins manage documents for every company audience.
 */
export function audiencesFor(roles = []) {
  const set = new Set();
  if (roles.includes('BUYER')) set.add('BUYER');
  if (roles.includes('APPROVER') || roles.includes('MANAGER')) set.add('APPROVER');
  if (roles.includes('FINANCE')) set.add('FINANCE');
  if (roles.includes('ADMIN')) ['BUYER', 'APPROVER', 'FINANCE'].forEach((a) => set.add(a));
  return [...set];
}

/**
 * Top chunks for a query vector. Run inside withOrg (row-level security also limits rows).
 *   - status APPROVED and indexed
 *   - the caller's company, or shared (organization_id IS NULL)
 *   - audience overlaps the caller's audiences
 *   - in force on asOf: effective_date <= asOf and not expired
 *   - only the newest version of each title (per company) that is in force
 * @returns [{ chunkId, documentId, title, version, docType, section, text, score }]
 */
export async function retrieve(
  tx,
  { organizationId, audiences, asOf, queryVector, topK, docTypes },
) {
  const vector = toPgVector(queryVector);
  const typeFilter =
    docTypes && docTypes.length
      ? Prisma.sql`AND d.doc_type = ANY(${docTypes}::text[])`
      : Prisma.empty;

  const rows = await tx.$queryRaw`
    WITH allowed AS (
      SELECT d.id, d.title, d.organization_id, d.effective_date, d.created_at
      FROM knowledge_documents d
      WHERE d.status = 'APPROVED'
        AND d.index_status = 'INDEXED'
        AND (d.organization_id IS NULL OR d.organization_id = ${organizationId}::uuid)
        AND d.audience && CAST(${audiences} AS "Audience"[])
        AND d.effective_date <= ${asOf}::date
        AND (d.expiry_date IS NULL OR d.expiry_date >= ${asOf}::date)
        ${typeFilter}
    ),
    newest AS (
      SELECT DISTINCT ON (title, organization_id) id
      FROM allowed
      ORDER BY title, organization_id, effective_date DESC, created_at DESC
    )
    SELECT c.id AS "chunkId", d.id AS "documentId", d.title, d.version, d.doc_type AS "docType",
           c.section, c.chunk_text AS text,
           1 - (c.embedding <=> ${vector}::vector) AS score
    FROM document_chunks c
    JOIN knowledge_documents d ON d.id = c.document_id
    WHERE c.document_id IN (SELECT id FROM newest) AND c.embedding IS NOT NULL
    ORDER BY c.embedding <=> ${vector}::vector
    LIMIT ${topK}`;

  return rows.map((r) => ({ ...r, score: Number(r.score) }));
}
