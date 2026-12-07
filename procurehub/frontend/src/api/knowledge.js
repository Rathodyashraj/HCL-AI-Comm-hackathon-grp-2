import { api } from './client.js';

/** AI-B. filters: { asOf?: 'YYYY-MM-DD', documentTypes?: [] } */
export async function askKnowledge(question, sessionId, filters) {
  const { data } = await api.post(
    '/ai/knowledge/ask',
    { question, ...(sessionId && { sessionId }), ...(filters && { filters }) },
    // Up to two model calls (follow-up rewrite + answer) of 8 s each, plus a retry.
    { timeout: 45000 },
  );
  return data;
}

export async function escalateQuestion(question, sessionId) {
  const { data } = await api.post('/ai/knowledge/escalate', {
    question,
    ...(sessionId && { sessionId }),
  });
  return data;
}

export async function listDocuments(params = {}) {
  const { data } = await api.get('/knowledge/documents', { params });
  return data;
}

/** fields: { title, doc_type, version, effective_date, expiry_date, audience: [] } */
export async function uploadDocument(file, fields) {
  const form = new FormData();
  form.append('file', file);
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined || value === null || value === '') continue;
    form.append(key, Array.isArray(value) ? value.join(',') : value);
  }
  const { data } = await api.post('/knowledge/documents', form, { timeout: 120000 });
  return data.document;
}

export async function reindexDocument(id) {
  const { data } = await api.post(`/knowledge/documents/${id}/reindex`, null, { timeout: 120000 });
  return data.document;
}
