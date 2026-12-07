import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { requireRole } from '../../middleware/requireRole.js';
import { validate } from '../../middleware/validate.js';
import * as controller from './catalog.controller.js';
import { priceQuerySchema, searchQuerySchema, skuParamsSchema } from './catalog.schemas.js';

// Mounted at /api/catalog. Pending companies may browse, but see list prices only.
export const catalogRouter = Router();

catalogRouter.use(authenticate, requireRole('BUYER'));

catalogRouter.get('/categories', controller.categories);
catalogRouter.get('/items', validate({ query: searchQuerySchema }), controller.search);
catalogRouter.get('/items/:sku', validate({ params: skuParamsSchema }), controller.detail);
catalogRouter.get(
  '/items/:sku/price',
  validate({ params: skuParamsSchema, query: priceQuerySchema }),
  controller.price,
);
