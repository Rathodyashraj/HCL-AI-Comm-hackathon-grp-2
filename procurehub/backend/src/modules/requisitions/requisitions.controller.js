import * as service from './requisitions.service.js';

export async function formOptions(req, res) {
  res.json(await service.formOptions(req.user));
}

export async function previewFromCart(req, res) {
  res.json(await service.previewFromCart(req.user, req.body));
}

export async function create(req, res) {
  res.status(201).json({ requisition: await service.createFromCart(req.user, req.body) });
}

export async function list(req, res) {
  res.json(await service.list(req.user, req.valid.query));
}

export async function get(req, res) {
  res.json({ requisition: await service.get(req.user, req.valid.params.id) });
}

export async function preview(req, res) {
  res.json(await service.previewExisting(req.user, req.valid.params.id));
}

export async function update(req, res) {
  res.json({ requisition: await service.update(req.user, req.valid.params.id, req.body) });
}

export async function remove(req, res) {
  await service.remove(req.user, req.valid.params.id);
  res.status(204).end();
}

export async function submit(req, res) {
  res.json({ requisition: await service.submit(req.user, req.valid.params.id) });
}
