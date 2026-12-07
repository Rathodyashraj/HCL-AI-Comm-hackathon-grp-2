# ProcureHub architecture

ProcureHub is one React app, one Express API and one PostgreSQL database. The API owns every business
rule and both AI pipelines; the browser never talks to the model or the database. A PDF version of this
page is in `docs/architecture.pdf`.

## System

```mermaid
flowchart TB
  subgraph Browser
    UI["React + Vite app<br/>catalogue, cart, requisitions, approvals,<br/>orders, invoices, buying assistant,<br/>Ask ProcureHub, documents"]
  end
  subgraph API["Express API (Node.js)"]
    MW["authenticate (JWT cookie)<br/>requireRole / requireActiveOrg<br/>Zod validate · rate limit"]
    MOD["Modules: auth · catalog · cart · requisitions<br/>approvals · purchasing · invoices · notifications"]
    AIA["AI-A buying assistant"]
    AIB["AI-B knowledge assistant"]
    GEM["Gemini client (gemini.js)<br/>mask · timeout · retry · Zod check"]
    EMB["Embeddings (embeddings.js)<br/>bge-small, local"]
    CRON["node-cron<br/>approval reminders"]
  end
  subgraph DB["PostgreSQL 16 + pgvector"]
    RLS["Business tables<br/>row-level security per company"]
    VEC["Document chunks<br/>vector(384), HNSW"]
  end
  Gemini[("Google Gemini")]
  UI -- "/api (httpOnly cookie)" --> MW --> MOD
  MW --> AIA
  MW --> AIB
  MOD -- "withOrg(orgId)" --> RLS
  AIA --> GEM
  AIB --> GEM
  AIB --> EMB
  AIB -- "filter in SQL, then similarity" --> VEC
  GEM -- "masked input, JSON schema" --> Gemini
  CRON --> RLS
```

**Request chain.** `authenticate` reads the JWT from an httpOnly, SameSite=Lax cookie and sets the user
(id, company, roles, approver title). `requireRole` checks the role; `requireActiveOrg` blocks companies
still pending GST verification; `validate` checks body, query and params with Zod. Services then run inside
`withOrg(orgId)`: a transaction that first sets `app.org_id`, so PostgreSQL row-level security only lets the
query see and write that company's rows. The company id comes only from the token, never from the request.

**Money and numbers.** All amounts are BigInt paise in the database and in code (INR 15,06,000 is
150600000). Prices, totals, GST (18%), budgets, approval routes and invoice matches are computed on the
server by pure, unit-tested functions; rates and limits come from `config/business.js` or seeded rows.

## Data model

```mermaid
erDiagram
  Organization ||--o{ User : employs
  Organization ||--o{ CostCenter : has
  Organization ||--o{ ContractPrice : "agreed prices"
  CatalogItem ||--o{ ContractPrice : "tiers per company"
  Supplier ||--o{ CatalogItem : supplies
  User ||--o| Cart : owns
  Cart ||--o{ CartItem : contains
  User ||--o{ Requisition : raises
  CostCenter ||--o{ Requisition : "charged to"
  Requisition ||--o{ RequisitionLine : lines
  Requisition ||--o{ ApprovalStep : "route (by round)"
  Organization ||--o{ ApprovalRule : "matrix 2026.2"
  Requisition ||--o{ PurchaseOrder : "one per supplier"
  PurchaseOrder ||--o{ PurchaseOrderLine : lines
  PurchaseOrder ||--o{ GoodsReceipt : receipts
  GoodsReceipt ||--o{ GoodsReceiptLine : "received / damaged"
  PurchaseOrder ||--o{ Invoice : billed
  Invoice ||--o{ InvoiceLine : lines
  KnowledgeDocument ||--o{ DocumentChunk : "sections + vectors"
  Organization ||--o{ KnowledgeDocument : "own (null = shared)"
  User ||--o{ AiInteraction : "masked AI log"
  User ||--o{ Notification : receives
  Organization ||--o{ AuditLog : "insert-only"
  Organization ||--o{ Counter : "REQ / PO / GRN numbers"
```

Every business table carries `organization_id` with a forced row-level security policy. Shared reference
data (catalogue items, suppliers, the simulated GST registry) is read-only for the app role; the audit log
and the AI log are insert-only. Knowledge documents with no company are shared with every company.

## Purchase flow

Registration (GSTIN and PAN rules, simulated GST registry check) → catalogue with contract tiers →
cart → requisition (budget before and after, approval route, split delivery, duplicate warning) →
approvals in order (Department head, Finance controller, CFO; Procurement manager for off-contract items;
auto-approval up to INR 50,000) → on the last approval one transaction re-checks and commits the budget,
issues the purchase order(s) and moves the requisition to ORDERED → goods receipts (never above ordered;
backorders with revised dates) → three-way match of invoices (price within +1%, quantity within good units
received) → release of matched invoices by Finance; only the Finance controller can accept a price variance.

## AI-A buying assistant

```mermaid
flowchart LR
  Q["Buyer's request<br/>(+ last 3 turns)"] --> X["1. Extract (Gemini)<br/>needs, quantities,<br/>limits, budget, date"]
  X --> G["2. Ground (code)<br/>every number must appear<br/>in the buyer's words"]
  G --> C{"Quantity or<br/>category missing?"}
  C -- yes --> CQ["Clarifying question"]
  C -- no --> S["3. Search (code)<br/>contract items only,<br/>Postgres full-text"]
  S --> P["4. Choose (Gemini)<br/>one SKU per need from<br/>the shortlist, no prices"]
  P --> V["5. Check (code)<br/>SKU must be on the shortlist"]
  V --> M["6. Compute (code)<br/>tier prices, totals, budget,<br/>split delivery, limit flags"]
  M --> R["Response checked with Zod,<br/>logged (masked)"]
```

The model reads text and picks from a shortlist; it never produces a price, total or budget figure the app
uses. If the model is off, times out or answers badly twice, the assistant returns `fallback: true` with
ordinary catalogue results for the extracted (or raw) keywords.

## AI-B knowledge assistant

```mermaid
flowchart LR
  Q["Question<br/>(+ last 3 questions)"] --> RW["1. Rewrite follow-up<br/>(Gemini, only with history)"]
  RW --> E["2. Embed query<br/>(bge-small, local)"]
  E --> F["3. SQL filter first<br/>approved · own company or shared ·<br/>audience · in force · newest version"]
  F --> K["4. Rank chunks<br/>pgvector cosine, top 5"]
  K --> T{"Top score<br/>&lt; 0.65?"}
  T -- yes --> NF["Not found +<br/>send to account manager<br/>(no model call)"]
  T -- no --> A["5. Answer (Gemini)<br/>only from numbered excerpts,<br/>cite excerpt numbers"]
  A --> CK["6. Check (code)<br/>citations must be excerpts sent;<br/>sources and confidence by code"]
```

Documents are Markdown with front matter (title, type, version, effective and expiry dates, company,
audience) or PDF with the same metadata. Each `##` section (or PDF page) is a chunk of up to about 400
tokens with a 50-token overlap; `title > section: text` is embedded locally. Filtering happens in SQL before
similarity, so another company's terms, staff-only documents and expired versions never reach the model.
Settings and the threshold tuning: `docs/ai-evidence/retrieval-settings.md`.

## Shared AI client

Every model call goes through `ai/gemini.js`: personal identifiers (GSTIN, PAN, email, mobile) are masked,
user and document text is sent inside `<input>` tags as data, the reply must match a Zod schema (also sent to
Gemini as the response schema), each call has an 8-second timeout and one retry on invalid output, HTTP 429
or 5xx, and failures become `AiUnavailableError` so each feature shows its fallback. Each AI request is
logged to `AiInteraction` (masked question, response, sources, confidence, latency, fallback flag).
