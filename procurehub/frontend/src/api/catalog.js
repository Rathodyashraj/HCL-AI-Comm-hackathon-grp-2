import { api } from './client.js';

/** params: { query, category, contractOnly, shipsWithinDays, page, size } */
export async function searchItems(params, { signal } = {}) {
  const clean = Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''),
  );
  const { data } = await api.get('/catalog/items', { params: clean, signal });
  return data;
}

export async function getCategories() {
  const { data } = await api.get('/catalog/categories');
  return data.categories;
}

export async function getItem(sku) {
  const { data } = await api.get(`/catalog/items/${encodeURIComponent(sku)}`);
  return data;
}

export async function getPrice(sku, qty, { signal } = {}) {
  const { data } = await api.get(`/catalog/items/${encodeURIComponent(sku)}/price`, {
    params: { qty },
    signal,
  });
  return data;
}
