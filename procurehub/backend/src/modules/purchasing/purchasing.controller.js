import * as service from './purchasing.service.js';

export async function list(req, res) {
  res.json(await service.list(req.user, req.valid.query));
}

export async function get(req, res) {
  res.json({ purchaseOrder: await service.get(req.user, req.valid.params.id) });
}

export async function receive(req, res) {
  res.status(201).json(await service.receive(req.user, req.valid.params.id, req.body));
}
