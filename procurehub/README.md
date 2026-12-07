# ProcureHub

A B2B procurement portal for HCLTech AI Commerce Hackathon **Use Case 1**. Companies register with
their GSTIN, buy at their own contract prices, get requisitions approved, issue purchase orders,
record deliveries and match supplier invoices. Two AI assistants help: a **buying assistant**
(AI-A) that turns a request in plain English into a priced recommendation, and **Ask ProcureHub**
(AI-B) that answers questions from the company's approved documents with sources.

The demo data follows the brief: Meridian Industries (Hyderabad, Net 30) and Zenith Textiles (Net 45),
the six brief products, approval matrix 2026.2, purchase order PO-MI-26-00794 and invoices
INV-26-7731, 7742 and 7758. Every amount the app shows matches the brief's reference numbers.

## Stack

| Layer    | Technology                                                                                                                                     |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Backend  | **Node.js 20+ and Express 5** (plain JavaScript, ES modules), Zod validation                                                                   |
| Database | PostgreSQL 16 with pgvector, Prisma 6, row-level security per company                                                                          |
| Frontend | React 18, Vite, React Router, Tailwind CSS, Axios                                                                                              |
| AI       | Google Gemini via `@google/genai` (JSON responses checked with Zod); local embeddings with `bge-small-en-v1.5` via `@huggingface/transformers` |
| Other    | node-cron (approval reminders), pdf-parse and marked (documents), Vitest and Supertest (tests)                                                 |

> The brief asks for a Java backend. The team chose Node.js + Express and plain JavaScript for the
> whole stack; this is a deliberate, stated deviation.

## Prerequisites

- **Node.js 20.19 or newer** (22 LTS recommended) and npm 10+.
- **PostgreSQL 16 with the pgvector extension**, running locally.
  - Ubuntu: `sudo apt install postgresql-16 postgresql-16-pgvector`
  - macOS: `brew install postgresql@16 pgvector`
  - Windows: PostgreSQL 16 from EDB, then pgvector from its README (build with the "x64 Native Tools" prompt).
- A PostgreSQL superuser login (for example `postgres`) that `db:reset` uses to create the database, the
  extension and the app role.
- Optional: a free **Gemini API key** from [Google AI Studio](https://aistudio.google.com/apikey). Without it
  the app works fully; the AI assistants show their fallbacks.
- Internet the first time `db:reset` runs: it downloads the embedding model once (about 35 MB) into
  `backend/.cache/models`.

## Setup

```bash
cd procurehub
npm install
cp backend/.env.example backend/.env
```

Edit `backend/.env`:

| Setting                                         | What to put                                                                                                                                                      |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `JWT_SECRET`                                    | A long random string: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`                                                           |
| `DATABASE_ADMIN_URL`, `TEST_DATABASE_ADMIN_URL` | Your superuser, e.g. `postgresql://postgres:<password>@localhost:5432/procurehub` and `.../procurehub_test`                                                      |
| `DATABASE_URL`, `TEST_DATABASE_URL`             | Keep the user `procurehub_app` and choose any password, the **same in both** (a PostgreSQL role is shared by all databases); `db:reset` creates the role with it |
| `GEMINI_API_KEY`                                | Your key, or leave empty to run without AI                                                                                                                       |
| `GEMINI_MODEL`                                  | A current model from AI Studio; `gemini-3.5-flash-lite` works with new keys (`gemini-2.5-flash` no longer does)                                                  |
| `DEMO_TODAY`                                    | Keep `2026-11-25` so dates match the brief                                                                                                                       |

Then create, migrate and seed the database (safe to run any time; it wipes and reloads everything):

```bash
npm run db:reset
```

## Run

```bash
npm run dev
```

- Web app: http://localhost:5173 (Vite proxies `/api` to the backend)
- API: http://localhost:4000/api (health check: `/api/health`)

## Demo accounts

Password for every account: **`Demo@1234`**

| Email                             | Role                                                  | Lands on  |
| --------------------------------- | ----------------------------------------------------- | --------- |
| rohan.mehta@meridian-ind.example  | Buyer, cost center CC-PUN-IT (main demo user)         | Catalogue |
| meera.pillai@meridian-ind.example | Buyer, CC-HYD-OPS (requester of PO-MI-26-00794)       | Catalogue |
| suresh.menon@meridian-ind.example | Approver, Department head                             | Approvals |
| kavita.rao@meridian-ind.example   | Approver, Finance controller                          | Approvals |
| cfo@meridian-ind.example          | Approver, CFO                                         | Approvals |
| vikram.shah@meridian-ind.example  | Manager, Procurement manager (off-contract approvals) | Approvals |
| neeraj.bhat@meridian-ind.example  | Finance (accounts payable)                            | Invoices  |
| admin@meridian-ind.example        | Admin (documents)                                     | Documents |
| anand.kulkarni@zenith-tex.example | Buyer at Zenith Textiles (company isolation)          | Catalogue |

To demo registration, register **Aurora Components Private Limited**, GSTIN `29AAKCA1234B1Z5`,
PAN `AAKCA1234B`, state Karnataka: it is in the simulated GST registry, so it is verified at once.
Any other valid GSTIN stays "pending verification".

## Useful commands

| Command                            | What it does                                                                                                                                             |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`                      | API (port 4000) and web app (port 5173) together                                                                                                         |
| `npm run db:reset`                 | Drop, migrate, apply row-level security, seed demo data and index the documents                                                                          |
| `npm test`                         | Backend tests (unit, database, API, AI with a fake model); uses `procurehub_test`, which it wipes                                                        |
| `npm run lint` / `npm run format`  | ESLint / Prettier                                                                                                                                        |
| `npm run demo:check`               | With `npm run dev` running and a fresh `db:reset`: walks through acceptance scenarios 1 to 18 over HTTP and checks every number (reset again afterwards) |
| `npm run ai:ping`                  | One test call to Gemini: checks the key and model                                                                                                        |
| `npm run ai:retrieval-check`       | AI-B retrieval scores for the evidence questions (no Gemini call)                                                                                        |
| `npm run knowledge:pdf -w backend` | Rebuilds the VL-14 datasheet PDF from its Markdown source                                                                                                |

## Folder map

```
procurehub/
├── backend/
│   ├── prisma/            schema.prisma, migrations/, sql/ (pgvector + app role, row-level security),
│   │                      seed/ (companies, catalogue, matrix, history, GST registry, knowledge), reset.js
│   ├── src/
│   │   ├── app.js, server.js
│   │   ├── config/        env.js (validated .env), business.js (GST, tolerance, thresholds, AI settings)
│   │   ├── db/            prisma.js (app + admin clients), withOrg.js (per-company transaction)
│   │   ├── middleware/    authenticate, requireRole, requireActiveOrg, validate, rateLimit, errorHandler
│   │   ├── modules/       auth, catalog, cart, requisitions, approvals, purchasing, invoices,
│   │   │                  notifications, assistant (AI-A), knowledge (AI-B)
│   │   ├── ai/            gemini.js (the only model client), embeddings.js, aiLog.js, prompts/
│   │   ├── jobs/          approvalReminders.js (node-cron)
│   │   └── utils/         money (paise), mask, audit, numbering, dates, errors
│   ├── scripts/           demoCheck, aiPing, retrievalCheck, buildDatasheetPdf
│   └── tests/             db/, unit/, api/, ai/, helpers/ (fake Gemini, offline test embedder)
├── frontend/src/
│   ├── pages/             auth, catalog, cart, requisitions, approvals, orders, invoices,
│   │                      assistant (AI-A), knowledge (AI-B), admin
│   ├── components/        ui/, layout/, catalog/, requisitions/, orders/
│   ├── api/               one file per backend module
│   └── utils/             formatINR (Indian grouping), formatDate, validators
├── knowledge/             approved documents for AI-B (Markdown with front matter + VL-14 datasheet PDF)
└── docs/                  architecture, guardrails, demo script, AI usage log, ai-evidence/, screenshots/
```

## How it fits together

See [docs/architecture.md](docs/architecture.md) (diagrams, data model, both AI pipelines) and
[docs/guardrails.md](docs/guardrails.md) (security, company isolation, AI safety). AI evidence is in
[docs/ai-evidence/](docs/ai-evidence/); the demo walkthrough is [docs/demo-script.md](docs/demo-script.md).

Key rules: money is integer paise and every amount is computed on the server; the AI model never
produces a number the app uses; every business query runs inside a per-company transaction that
PostgreSQL row-level security enforces; every request body and query is validated with Zod.

## Known limitations

- **Backend language:** Node.js + Express instead of the brief's Java (team decision).
- **Runs locally only:** no Docker, no deployment, no queues or caches. Chat memory and the AI rate
  limit are in memory, so they reset when the API restarts.
- **No brief document in the repo:** where the brief's own data was not available (Zenith's details,
  suppliers, product specifications, the text of the knowledge documents), realistic fictional values
  were written. All brief reference numbers are reproduced exactly.
- **Not built (out of scope or later):** OTP and forgot-password, admin user management, CSV price upload,
  returns and credit notes, PO PDF, a supplier portal and invoice entry (invoices are seeded), real
  payments (release is a sandbox status), email or SMS (notifications are in-app), AI-C agents.
  The AI-A quote request is a stub.
- **Stock is not reduced by orders;** catalogue stock stays as seeded so the demo is repeatable.
- **Dates:** calendar dates (required-by, delivery, invoice due dates, document validity) follow
  `DEMO_TODAY`; timestamps (submitted, approval due times, 48-hour damage window) use the real clock so
  the reminder job works.
- **Gemini free tier:** rate limits and occasional HTTP 503 replies happen. Both assistants then show
  their fallbacks (catalogue results, or the document excerpts word for word).
- **AI-B wording:** questions worded far from the documents (for example "who signs off" for "who
  approves") can score below the 0.65 threshold and get "not found" with the offer to ask the account
  manager. Thresholds and measurements: [docs/ai-evidence/retrieval-settings.md](docs/ai-evidence/retrieval-settings.md).
