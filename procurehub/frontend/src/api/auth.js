import { api } from './client.js';

export async function getMe() {
  const { data } = await api.get('/auth/me');
  return data.user;
}

export async function login(email, password) {
  const { data } = await api.post('/auth/login', { email, password });
  return data.user;
}

export async function logout() {
  await api.post('/auth/logout');
}

/** body: { company: {...}, admin: {...} } -> { organization, user } */
export async function registerOrganization(body) {
  const { data } = await api.post('/organizations/register', body);
  return data;
}
