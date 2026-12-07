import { Router } from 'express';
import { env } from '../../config/env.js';
import { authenticate } from '../../middleware/authenticate.js';
import { requireRole } from '../../middleware/requireRole.js';
import { authLimiter } from '../../middleware/rateLimit.js';
import { validate } from '../../middleware/validate.js';
import * as controller from './auth.controller.js';
import { loginSchema, orgIdParamsSchema, registerSchema } from './auth.schemas.js';

export const authRouter = Router();

authRouter.post(
  '/organizations/register',
  authLimiter,
  validate({ body: registerSchema }),
  controller.register,
);
authRouter.post('/auth/login', authLimiter, validate({ body: loginSchema }), controller.login);
authRouter.post('/auth/logout', controller.logout);
authRouter.get('/auth/me', authenticate, controller.me);

// Demo helper, not available in production.
if (env.NODE_ENV !== 'production') {
  authRouter.post(
    '/dev/verify-gstin/:orgId',
    authenticate,
    requireRole('ADMIN'),
    validate({ params: orgIdParamsSchema }),
    controller.verifyGstin,
  );
}
