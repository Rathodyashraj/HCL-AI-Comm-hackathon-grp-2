import * as service from './approvals.service.js';

export async function inbox(req, res) {
  res.json(await service.inbox(req.user, req.valid.query));
}

export async function get(req, res) {
  res.json(await service.get(req.user, req.valid.params.id));
}

export async function decide(req, res) {
  res.json(await service.decide(req.user, req.valid.params.id, req.body));
}
