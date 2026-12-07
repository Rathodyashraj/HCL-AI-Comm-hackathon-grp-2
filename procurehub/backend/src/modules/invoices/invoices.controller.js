import * as service from './invoices.service.js';

export async function list(req, res) {
  res.json(await service.list(req.user, req.valid.query));
}

export async function summary(req, res) {
  res.json(await service.summary(req.user));
}

export async function get(req, res) {
  res.json({ invoice: await service.get(req.user, req.valid.params.id) });
}

export async function release(req, res) {
  res.json({ invoice: await service.release(req.user, req.valid.params.id) });
}

export async function resolve(req, res) {
  res.json({ invoice: await service.resolve(req.user, req.valid.params.id, req.body) });
}
