import * as catalogService from './catalog.service.js';

export async function categories(req, res) {
  res.json({ categories: await catalogService.listCategories(req.user) });
}

export async function search(req, res) {
  res.json(await catalogService.searchItems(req.user, req.valid.query));
}

export async function detail(req, res) {
  res.json(await catalogService.getItem(req.user, req.valid.params.sku));
}

export async function price(req, res) {
  res.json(await catalogService.quote(req.user, req.valid.params.sku, req.valid.query.qty));
}
