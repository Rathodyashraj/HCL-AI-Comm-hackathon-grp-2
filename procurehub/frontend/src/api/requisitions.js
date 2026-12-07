import { api } from './client.js';

export async function getFormOptions() {
  const { data } = await api.get('/requisitions/form-options');
  return data;
}

/** Preview of the current cart: { costCenterId, deliveryLocation?, requiredBy? } */
export async function previewCart(body, { signal } = {}) {
  const { data } = await api.post('/requisitions/preview', body, { signal });
  return data;
}

/** Creates a draft from the cart: { costCenterId, deliveryLocation, requiredBy, justification } */
export async function createRequisition(body) {
  const { data } = await api.post('/requisitions', body);
  return data.requisition;
}

export async function listRequisitions(params) {
  const { data } = await api.get('/requisitions', { params });
  return data;
}

export async function getRequisition(id) {
  const { data } = await api.get(`/requisitions/${id}`);
  return data.requisition;
}

export async function previewRequisition(id) {
  const { data } = await api.get(`/requisitions/${id}/preview`);
  return data;
}

export async function updateRequisition(id, changes) {
  const { data } = await api.patch(`/requisitions/${id}`, changes);
  return data.requisition;
}

export async function deleteRequisition(id) {
  await api.delete(`/requisitions/${id}`);
}

export async function submitRequisition(id) {
  const { data } = await api.post(`/requisitions/${id}/submit`);
  return data.requisition;
}
