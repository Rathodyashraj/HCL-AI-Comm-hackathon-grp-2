import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { requireRole } from '../../middleware/requireRole.js';
import { requireActiveOrg } from '../../middleware/requireActiveOrg.js';
import { validate } from '../../middleware/validate.js';
import * as controller from './requisitions.controller.js';
import {
  createSchema,
  idParamsSchema,
  listQuerySchema,
  previewSchema,
  updateSchema,
} from './requisitions.schemas.js';

// Mounted at /api/requisitions.
export const requisitionsRouter = Router();
requisitionsRouter.use(authenticate);

// Buyers of a verified company create, edit and submit their own requisitions.
const buyer = [requireRole('BUYER'), requireActiveOrg];
const id = validate({ params: idParamsSchema });

requisitionsRouter.get('/form-options', ...buyer, controller.formOptions);
requisitionsRouter.post(
  '/preview',
  ...buyer,
  validate({ body: previewSchema }),
  controller.previewFromCart,
);
requisitionsRouter.post('/', ...buyer, validate({ body: createSchema }), controller.create);
requisitionsRouter.get(
  '/',
  requireRole('BUYER'),
  validate({ query: listQuerySchema }),
  controller.list,
);

// Detail: buyers see their own; approvers, finance and admins see the company's.
requisitionsRouter.get('/:id', id, controller.get);
requisitionsRouter.get('/:id/preview', ...buyer, id, controller.preview);
requisitionsRouter.patch(
  '/:id',
  ...buyer,
  validate({ params: idParamsSchema, body: updateSchema }),
  controller.update,
);
requisitionsRouter.delete('/:id', ...buyer, id, controller.remove);
requisitionsRouter.post('/:id/submit', ...buyer, id, controller.submit);
