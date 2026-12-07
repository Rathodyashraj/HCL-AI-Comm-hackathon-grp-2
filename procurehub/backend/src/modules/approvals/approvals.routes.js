import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { requireRole } from '../../middleware/requireRole.js';
import { validate } from '../../middleware/validate.js';
import * as controller from './approvals.controller.js';
import { decisionSchema, inboxQuerySchema, stepParamsSchema } from './approvals.schemas.js';

// Mounted at /api/approvals. Approvers and managers act on steps for their own title.
export const approvalsRouter = Router();
approvalsRouter.use(authenticate, requireRole('APPROVER', 'MANAGER'));

approvalsRouter.get('/', validate({ query: inboxQuerySchema }), controller.inbox);
approvalsRouter.get('/:id', validate({ params: stepParamsSchema }), controller.get);
approvalsRouter.post(
  '/:id/decision',
  validate({ params: stepParamsSchema, body: decisionSchema }),
  controller.decide,
);
