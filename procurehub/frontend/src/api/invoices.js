import { api } from './client.js';

/** status: OPEN | MATCHED | MATCHED_PARTIAL | ON_HOLD | RELEASED */
export async function listInvoices(params) {
  const { data } = await api.get('/invoices', { params });
  return data;
}

export async function getInvoiceSummary() {
  const { data } = await api.get('/invoices/summary');
  return data;
}

export async function releaseInvoice(id) {
  const { data } = await api.post(`/invoices/${id}/release`);
  return data.invoice;
}

/** action: QUERY_SUPPLIER | REQUEST_CREDIT_NOTE | ACCEPT_VARIANCE */
export async function resolveInvoice(id, action, note) {
  const { data } = await api.post(`/invoices/${id}/resolve`, { action, note });
  return data.invoice;
}
