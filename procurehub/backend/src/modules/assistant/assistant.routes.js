import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { requireRole } from '../../middleware/requireRole.js';
import { requireActiveOrg } from '../../middleware/requireActiveOrg.js';
import { aiLimiter } from '../../middleware/rateLimit.js';
import { validate } from '../../middleware/validate.js';
import * as controller from './assistant.controller.js';
import { assistantRequestSchema } from './assistant.schemas.js';

// Mounted at /api/ai. AI-A is for buyers of verified companies (contract prices only).
export const assistantRouter = Router();

assistantRouter.post(
  '/assistant',
  authenticate,
  requireRole('BUYER'),
  requireActiveOrg,
  aiLimiter,
  validate({ body: assistantRequestSchema }),
  controller.ask,
);
