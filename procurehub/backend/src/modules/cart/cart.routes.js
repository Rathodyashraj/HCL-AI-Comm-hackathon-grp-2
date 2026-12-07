import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { requireRole } from '../../middleware/requireRole.js';
import { requireActiveOrg } from '../../middleware/requireActiveOrg.js';
import { validate } from '../../middleware/validate.js';
import * as controller from './cart.controller.js';
import { addItemSchema, setQuantitySchema, skuParamsSchema } from './cart.schemas.js';

// Mounted at /api/cart. Only buyers of verified (ACTIVE) companies can use a cart.
export const cartRouter = Router();

cartRouter.use(authenticate, requireRole('BUYER'), requireActiveOrg);

cartRouter.get('/', controller.get);
cartRouter.delete('/', controller.clear);
cartRouter.post('/items', validate({ body: addItemSchema }), controller.add);
cartRouter.put(
  '/items/:sku',
  validate({ params: skuParamsSchema, body: setQuantitySchema }),
  controller.setQuantity,
);
cartRouter.delete('/items/:sku', validate({ params: skuParamsSchema }), controller.remove);
