import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import * as service from './notifications.service.js';

// Mounted at /api/notifications. Every signed-in user sees only their own.
export const notificationsRouter = Router();
notificationsRouter.use(authenticate);

const listQuery = z.object({
  unreadOnly: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  size: z.coerce.number().int().min(1).max(50).default(20),
});
const idParams = z.object({ id: z.uuid('Notification not found.') });

notificationsRouter.get('/', validate({ query: listQuery }), async (req, res) => {
  res.json(await service.list(req.user, req.valid.query));
});
notificationsRouter.post('/read-all', async (req, res) => {
  await service.markAllRead(req.user);
  res.status(204).end();
});
notificationsRouter.post('/:id/read', validate({ params: idParams }), async (req, res) => {
  await service.markRead(req.user, req.valid.params.id);
  res.status(204).end();
});
