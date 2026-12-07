import { api } from './client.js';

export async function getNotifications(params = {}) {
  const { data } = await api.get('/notifications', { params });
  return data;
}

export async function markRead(id) {
  await api.post(`/notifications/${id}/read`);
}

export async function markAllRead() {
  await api.post('/notifications/read-all');
}
