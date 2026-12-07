import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { requireRole } from '../../middleware/requireRole.js';
import { validate } from '../../middleware/validate.js';
import * as controller from './purchasing.controller.js';
import { poListQuerySchema, poParamsSchema, receiptSchema } from './purchasing.schemas.js';

// Mounted at /api/purchase-orders. Buyers receive goods; finance matches invoices against POs.
export const purchasingRouter = Router();
purchasingRouter.use(authenticate, requireRole('BUYER', 'FINANCE'));

purchasingRouter.get('/', validate({ query: poListQuerySchema }), controller.list);
purchasingRouter.get('/:id', validate({ params: poParamsSchema }), controller.get);

// Goods receipts are recorded by buyers.
purchasingRouter.post(
  '/:id/receipts',
  requireRole('BUYER'),
  validate({ params: poParamsSchema, body: receiptSchema }),
  controller.receive,
);
