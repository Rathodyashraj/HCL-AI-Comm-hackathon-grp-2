import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { requireRole } from '../../middleware/requireRole.js';
import { validate } from '../../middleware/validate.js';
import { AppError, ErrorCode } from '../../utils/errors.js';
import * as controller from './invoices.controller.js';
import { invoiceParamsSchema, listQuerySchema, resolveSchema } from './invoices.schemas.js';

// Mounted at /api/invoices. Finance works the invoices; the Finance controller and CFO
// (approvers) can also see them and resolve holds.
export const invoicesRouter = Router();

const FINANCE_APPROVER_TITLES = ['FINANCE_CONTROLLER', 'CFO'];
function requireInvoiceAccess(req, _res, next) {
  const { roles = [], title } = req.user;
  if (
    roles.includes('FINANCE') ||
    (roles.includes('APPROVER') && FINANCE_APPROVER_TITLES.includes(title))
  ) {
    return next();
  }
  return next(new AppError(ErrorCode.FORBIDDEN, 'You do not have access to this page.', 403));
}

const id = validate({ params: invoiceParamsSchema });

invoicesRouter.use(authenticate, requireInvoiceAccess);
invoicesRouter.get('/', validate({ query: listQuerySchema }), controller.list);
invoicesRouter.get('/summary', controller.summary);
invoicesRouter.get('/:id', id, controller.get);
invoicesRouter.post('/:id/release', requireRole('FINANCE'), id, controller.release);
invoicesRouter.post(
  '/:id/resolve',
  validate({ params: invoiceParamsSchema, body: resolveSchema }),
  controller.resolve,
);
