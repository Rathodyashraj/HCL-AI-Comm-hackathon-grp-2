import { api } from './client.js';

// Every call returns the whole cart, priced on the server.

export async function getCart() {
  const { data } = await api.get('/cart');
  return data;
}

export async function addToCart(sku, quantity) {
  const { data } = await api.post('/cart/items', { sku, quantity });
  return data;
}

export async function setCartQuantity(sku, quantity) {
  const { data } = await api.put(`/cart/items/${encodeURIComponent(sku)}`, { quantity });
  return data;
}

export async function removeFromCart(sku) {
  const { data } = await api.delete(`/cart/items/${encodeURIComponent(sku)}`);
  return data;
}

export async function clearCart() {
  const { data } = await api.delete('/cart');
  return data;
}
