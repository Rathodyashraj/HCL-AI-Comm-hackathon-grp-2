import { api } from './client.js';

/** status: 'OPEN' (waiting for me) or 'DECIDED' (my decisions) */
export async function getInbox(params) {
  const { data } = await api.get('/approvals', { params });
  return data;
}

export async function getApproval(stepId) {
  const { data } = await api.get(`/approvals/${stepId}`);
  return data;
}

/** decision: 'APPROVE' | 'REJECT' | 'SEND_BACK' */
export async function decide(stepId, decision, comment) {
  const { data } = await api.post(`/approvals/${stepId}/decision`, { decision, comment });
  return data;
}
