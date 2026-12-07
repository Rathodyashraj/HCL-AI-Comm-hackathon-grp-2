import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import morgan from 'morgan';
import { env } from './config/env.js';
import { maskText } from './utils/mask.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { catalogRouter } from './modules/catalog/catalog.routes.js';
import { cartRouter } from './modules/cart/cart.routes.js';
import { requisitionsRouter } from './modules/requisitions/requisitions.routes.js';
import { approvalsRouter } from './modules/approvals/approvals.routes.js';
import { purchasingRouter } from './modules/purchasing/purchasing.routes.js';
import { notificationsRouter } from './modules/notifications/notifications.routes.js';
import { invoicesRouter } from './modules/invoices/invoices.routes.js';
import { documentsRouter, knowledgeAskRouter } from './modules/knowledge/knowledge.routes.js';
import { assistantRouter } from './modules/assistant/assistant.routes.js';

// Request log line with GSTIN/PAN/email/mobile masked in the URL.
morgan.token('safe-url', (req) => maskText(req.originalUrl));
const logFormat = ':method :safe-url :status :response-time ms';

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(cors({ origin: env.CORS_ORIGIN, credentials: true }));
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use(morgan(logFormat, { skip: () => env.NODE_ENV === 'test' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use('/api', authRouter);
  app.use('/api/catalog', catalogRouter);
  app.use('/api/cart', cartRouter);
  app.use('/api/requisitions', requisitionsRouter);
  app.use('/api/approvals', approvalsRouter);
  app.use('/api/purchase-orders', purchasingRouter);
  app.use('/api/notifications', notificationsRouter);
  app.use('/api/invoices', invoicesRouter);
  app.use('/api/ai', assistantRouter);
  app.use('/api/ai/knowledge', knowledgeAskRouter);
  app.use('/api/knowledge/documents', documentsRouter);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
