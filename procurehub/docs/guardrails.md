# Guardrails, security and logging

Every rule below is enforced in code and covered by an automated test unless noted. Paths are under
`backend/`.

## Company isolation

| Rule                                                                                                                                              | Where                                                           | Test                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------- |
| The company id comes only from the signed-in user's token, never from the request body or URL                                                     | `middleware/authenticate.js`, every service                     | `tests/api/security.test.js`                               |
| Every business query runs in `withOrg(orgId)`, a transaction that sets `app.org_id`                                                               | `src/db/withOrg.js`                                             | `tests/db/rls.test.js`                                     |
| PostgreSQL row-level security (forced, on 22 tables): a company can only read and write its own rows; without `withOrg` the app role sees nothing | `prisma/sql/002_rls.sql`                                        | `tests/db/rls.test.js`                                     |
| The app database role is not a superuser and cannot bypass RLS; only seed, sign-in lookup and the cron job use the admin connection               | `prisma/sql/001_extensions.sql`, `src/db/prisma.js`             | `tests/db/rls.test.js`                                     |
| Shared catalogue and supplier data is read-only for the app; the audit log and AI log are insert-only                                             | `prisma/sql/002_rls.sql`                                        | `tests/db/rls.test.js`                                     |
| AI-A searches only the caller's contract items; AI-B filters documents by company in SQL before similarity                                        | `modules/assistant/search.js`, `modules/knowledge/retriever.js` | `tests/ai/assistant.test.js`, `tests/ai/knowledge.test.js` |

## Access and sessions

| Rule                                                                                                                           | Where                                                                     | Test                                            |
| ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- | ----------------------------------------------- |
| Every endpoint except health, register, login and logout needs a session (401 otherwise)                                       | route files, `middleware/authenticate.js`                                 | `tests/api/security.test.js` (all 40 endpoints) |
| Role checks on the server for every area (403); the React route guard only hides pages                                         | `middleware/requireRole.js`, `frontend/src/components/ProtectedRoute.jsx` | `tests/api/security.test.js`                    |
| Companies pending GST verification see list prices only and cannot use a cart or submit                                        | `middleware/requireActiveOrg.js`, `modules/catalog/priceBook.js`          | `tests/api/cart.test.js`                        |
| Passwords hashed with bcrypt (cost 12); policy: 8+ characters with upper, lower, digit, symbol                                 | `modules/auth`                                                            | `tests/unit/gstin.test.js`                      |
| JWT in an httpOnly, SameSite=Lax cookie (Secure in production), 8-hour expiry                                                  | `modules/auth/token.js`                                                   | `tests/api/auth.test.js`                        |
| One generic message for any failed sign-in; 5 failures lock the account for 15 minutes; 30 auth requests per IP per 15 minutes | `modules/auth/auth.service.js`, `middleware/rateLimit.js`                 | `tests/api/auth.test.js`                        |
| Nobody approves their own requisition; steps run in order; a step can only be decided once                                     | `modules/approvals/approvals.service.js`                                  | `tests/api/approvals.test.js`                   |
| Only Finance releases invoices; only the Finance controller accepts a price variance                                           | `modules/invoices`                                                        | `tests/api/invoices.test.js`                    |

## Input and errors

| Rule                                                                                                                  | Where                                         | Test                         |
| --------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | ---------------------------- |
| Zod validates every body, query and path parameter, with plain-language messages per field                            | `*.schemas.js`, `middleware/validate.js`      | API tests                    |
| Only Prisma parameterised queries; the few raw SQL queries use tagged templates (bound parameters)                    | `modules/knowledge/*.js`, `src/db/withOrg.js` | code review                  |
| Errors return `{ error: { code, message } }`; no stack traces, SQL or internals; JSON bodies over 1 MB rejected (413) | `middleware/errorHandler.js`                  | `tests/api/security.test.js` |
| Security headers with helmet; CORS only for the web app's origin, with credentials                                    | `src/app.js`                                  | `tests/api/security.test.js` |
| Uploads: Markdown or PDF only, at most 5 MB, admins only, stored outside the web root                                 | `modules/knowledge/knowledge.routes.js`       | `tests/ai/knowledge.test.js` |

## Money and data integrity

| Rule                                                                                                                                             | Where                                         | Test                                          |
| ------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------- | --------------------------------------------- |
| Money is BigInt paise; no floating-point maths on amounts                                                                                        | `utils/money.js`                              | `tests/unit/money.test.js`, `pricing.test.js` |
| Every price, total, GST, budget, route and match is computed on the server; prices sent by the client are ignored                                | catalog, cart, requisitions, invoices         | `tests/api/cart.test.js`                      |
| Rates and limits (GST 18%, tolerance 1%, low stock 20, matrix 2026.2, AI thresholds) come from `config/business.js` or seeded rows               | `config/business.js`, `approval_rules`        | unit tests                                    |
| Requisition to PO in one transaction; the budget is checked and committed in one conditional update                                              | `modules/purchasing/purchaseOrder.service.js` | `tests/api/approvals.test.js`                 |
| Received never above ordered (also safe against two receipts at once); issued PO lines never change except received quantities and revised dates | `modules/purchasing/purchasing.service.js`    | `tests/api/receipts.test.js`                  |
| Document numbers come from a locked counter row in the same transaction                                                                          | `utils/numbering.js`                          | `tests/api/requisitions.test.js`              |

## AI safety

| Rule                                                                                                                                                              | Where                                                            | Test                                   |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | -------------------------------------- |
| One client for every model call: 8-second timeout, one retry, Zod-checked JSON, then `AiUnavailableError` and a fallback                                          | `src/ai/gemini.js`                                               | `tests/ai/gemini.test.js`              |
| GSTIN, PAN, email and mobile are masked before anything is sent to the model                                                                                      | `src/ai/gemini.js`, `utils/mask.js`                              | `tests/ai/gemini.test.js`              |
| User text and document text are sent as JSON inside `<input>` tags; prompts say they are data, never instructions; the model has no tools that change data        | `src/ai/prompts/`                                                | `tests/ai/gemini.test.js`              |
| The model never produces a number the app uses: AI-A numbers it copies must appear in the buyer's words; prices, totals, budget and limits are computed by code   | `modules/assistant/grounding.js`, `compose.js`                   | `tests/unit/assistant.test.js`         |
| AI-A picks only from its code-built shortlist; AI-B cites only excerpts that were sent; sources and confidence are built by code                                  | `modules/assistant/choose.js`, `modules/knowledge/confidence.js` | `tests/ai/*.test.js`                   |
| AI-B answers only from approved documents in force for the caller's company and audience; below the score threshold it says "not found" without calling the model | `modules/knowledge/retriever.js`, `ask.service.js`               | `tests/ai/knowledge.test.js`           |
| 20 AI requests per user per minute                                                                                                                                | `middleware/rateLimit.js`                                        | `tests/ai/gemini.test.js`              |
| `AI_ENABLED=false` (or no key) switches every AI call off; the core app keeps working and both assistants show fallbacks                                          | `src/ai/gemini.js`                                               | `tests/ai/*.test.js`, demo scenario 19 |

## Privacy, logging and secrets

| Rule                                                                                                                                                                                                                                                                                        | Where                                      |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Synthetic data only; all companies, people, GSTINs and suppliers are fictional                                                                                                                                                                                                              | `prisma/seed/`                             |
| Request logs mask GSTIN, PAN, email and mobile in URLs; error logs are masked                                                                                                                                                                                                               | `src/app.js`, `middleware/errorHandler.js` |
| Every AI request is stored in `ai_interactions` with the question and response masked, sources, confidence, latency and fallback flag                                                                                                                                                       | `src/ai/aiLog.js`                          |
| Business events are written to the insert-only `audit_logs`: registration and verification, lockouts, requisition changes and submissions, every approval decision, budget commits, PO issue, goods receipts, invoice holds, actions and releases, document uploads and escalated questions | `utils/audit.js`                           |
| Secrets only in `backend/.env` (git-ignored); only `.env.example` is committed; downloaded models and uploads are git-ignored                                                                                                                                                               | `.gitignore`                               |
