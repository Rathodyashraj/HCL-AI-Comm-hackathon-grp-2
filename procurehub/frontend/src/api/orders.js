import { api } from './client.js';

export async function listOrders(params) {
  const { data } = await api.get('/purchase-orders', { params });
  return data;
}

export async function getOrder(id) {
  const { data } = await api.get(`/purchase-orders/${id}`);
  return data.purchaseOrder;
}

/** body: { lines: [{ poLineId, qtyReceived, qtyDamaged, revisedDate? }], note? } */
export async function recordReceipt(id, body) {
  const { data } = await api.post(`/purchase-orders/${id}/receipts`, body);
  return data; // { goodsReceipt, purchaseOrder }
}
