import * as service from './assistant.service.js';

export async function ask(req, res) {
  res.json(await service.ask(req.user, req.body));
}
