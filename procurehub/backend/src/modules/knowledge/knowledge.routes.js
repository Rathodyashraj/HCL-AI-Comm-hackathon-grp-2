import { extname } from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { business } from '../../config/business.js';
import { authenticate } from '../../middleware/authenticate.js';
import { requireRole } from '../../middleware/requireRole.js';
import { aiLimiter } from '../../middleware/rateLimit.js';
import { validate } from '../../middleware/validate.js';
import { AppError, ErrorCode } from '../../utils/errors.js';
import * as controller from './knowledge.controller.js';
import { SUPPORTED_EXTENSIONS } from './documentSource.js';
import {
  askSchema,
  documentParamsSchema,
  documentsQuerySchema,
  escalateSchema,
  uploadFieldsSchema,
} from './knowledge.schemas.js';

// AI-B questions: any signed-in user. Mounted at /api/ai/knowledge.
export const knowledgeAskRouter = Router();
knowledgeAskRouter.use(authenticate);
knowledgeAskRouter.post('/ask', aiLimiter, validate({ body: askSchema }), controller.ask);
knowledgeAskRouter.post('/escalate', validate({ body: escalateSchema }), controller.escalate);

// Document management: admins. Mounted at /api/knowledge/documents.
export const documentsRouter = Router();
documentsRouter.use(authenticate, requireRole('ADMIN'));

const MAX_MB = business.ai.retrieval.uploadMaxBytes / (1024 * 1024);
const multerUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: business.ai.retrieval.uploadMaxBytes, files: 1 },
  fileFilter: (_req, file, cb) =>
    cb(null, SUPPORTED_EXTENSIONS.includes(extname(file.originalname).toLowerCase())),
});

/** Runs multer and turns its errors into clear 400/413 messages. */
function uploadFile(req, res, next) {
  multerUpload.single('file')(req, res, (err) => {
    if (err?.code === 'LIMIT_FILE_SIZE') {
      return next(
        new AppError(ErrorCode.PAYLOAD_TOO_LARGE, `The file is larger than ${MAX_MB} MB.`, 413),
      );
    }
    if (err)
      return next(new AppError(ErrorCode.VALIDATION_ERROR, 'The upload could not be read.', 400));
    if (!req.file) {
      return next(
        new AppError(
          ErrorCode.VALIDATION_ERROR,
          'Choose a Markdown (.md) or PDF file to upload.',
          400,
          [{ field: 'file', message: 'Choose a Markdown (.md) or PDF file.' }],
        ),
      );
    }
    return next();
  });
}

documentsRouter.get('/', validate({ query: documentsQuerySchema }), controller.listDocuments);
documentsRouter.post(
  '/',
  uploadFile,
  validate({ body: uploadFieldsSchema }),
  controller.uploadDocument,
);
documentsRouter.post(
  '/:id/reindex',
  validate({ params: documentParamsSchema }),
  controller.reindexDocument,
);
