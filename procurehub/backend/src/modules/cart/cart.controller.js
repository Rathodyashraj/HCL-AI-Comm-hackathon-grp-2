import * as cartService from './cart.service.js';

export async function get(req, res) {
  res.json(await cartService.getCart(req.user));
}

export async function add(req, res) {
  res.json(await cartService.addItem(req.user, req.body.sku, req.body.quantity));
}

export async function setQuantity(req, res) {
  res.json(await cartService.setQuantity(req.user, req.valid.params.sku, req.body.quantity));
}

export async function remove(req, res) {
  res.json(await cartService.removeItem(req.user, req.valid.params.sku));
}

export async function clear(req, res) {
  res.json(await cartService.clearCart(req.user));
}
