# AI-B retrieval settings

How Ask ProcureHub finds the document excerpts it answers from, and how the thresholds were chosen.
Values live in `backend/src/config/business.js` (`ai.retrieval`).

## Settings

| Setting                                 | Value                                                                                                                                                                    |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Embedding model                         | `Xenova/bge-small-en-v1.5` (local, via `@huggingface/transformers`, 8-bit)                                                                                               |
| Dimensions                              | 384, L2-normalised; similarity = cosine (pgvector `<=>`, HNSW index)                                                                                                     |
| Query text                              | bge query prefix + question ("Represent this sentence for searching relevant passages: ")                                                                                |
| Passage text                            | `title > section: text`                                                                                                                                                  |
| Chunking                                | One chunk per `##` section (Markdown) or per page (PDF); sections over about 400 tokens are split with a 50-token overlap; every piece keeps its heading                 |
| Top-k                                   | 5 chunks sent to the model                                                                                                                                               |
| Not-found threshold (`minScore`)        | 0.65: below this, "not found" without calling the model                                                                                                                  |
| High-confidence threshold (`highScore`) | 0.67, and the answer must be directly stated                                                                                                                             |
| Follow-up memory                        | last 3 questions per session, 30 minutes                                                                                                                                 |
| Generation model                        | `GEMINI_MODEL` (default `gemini-3.5-flash-lite`; `gemini-2.5-flash` is no longer offered to new API keys), JSON response schema, temperature 0.2, 8 s timeout, one retry |

## Filters (applied in SQL before similarity)

- Document status APPROVED and indexed.
- The caller's company, or shared documents (organization NULL). Row-level security is a second lock.
- Audience overlaps the caller's audiences: Buyer, Approver (approvers and managers), Finance; admins get all three. Company users never get Staff.
- In force on the as-of date (`DEMO_TODAY`, 25 Nov 2026): effective date on or before it, not expired.
- Only the newest version of each title that is in force (so policy 2025.3, which expired on 31 Mar 2026, never reaches the model).

## Confidence (decided by code, not the model)

| Evidence                                                          | Confidence                                                                                                | followUpRequired |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ---------------- |
| Top score >= 0.67 and the answer is directly stated in an excerpt | HIGH                                                                                                      | false            |
| Top score >= 0.65 but not directly stated, or under 0.67          | MEDIUM (LOW if only one excerpt under 0.67 supports it)                                                   | true             |
| Top score < 0.65, model says not answerable, or no valid citation | Not found: "The approved documents don't cover this. Shall I send your question to your account manager?" | true             |

Citations are checked: only excerpt numbers that were actually sent count. Sources (document, section, version) are built by code from the cited excerpts.

## Tuning run

Measured with `npm run ai:retrieval-check` after `npm run db:reset` (real model, `DEMO_TODAY=2026-11-25`).
Top score of the best excerpt for each question, and whether it is the right one:

| User                   | Question                                                    | Top excerpt                                     | Score |
| ---------------------- | ----------------------------------------------------------- | ----------------------------------------------- | ----- |
| Rohan (Meridian buyer) | Who needs to approve an order of INR 15 lakh?               | Procurement Policy > Approval matrix (v2026.2)  | 0.677 |
| Rohan                  | Who needs to approve an order above INR 25 lakh?            | Procurement Policy > Approval matrix (v2026.2)  | 0.723 |
| Rohan                  | What are our payment terms?                                 | Meridian Industries Trade Terms > Payment terms | 0.684 |
| Anand (Zenith buyer)   | What are our payment terms?                                 | Zenith Textiles Trade Terms > Payment terms     | 0.681 |
| Rohan                  | What warranty does the VL-14 laptop have?                   | VL-14 Datasheet (PDF) > Warranty and support    | 0.872 |
| Rohan                  | How long do I have to report damaged goods?                 | Delivery and Goods Receipt > Damaged goods      | 0.835 |
| Neeraj (Finance)       | What happens if an invoice price is above the PO price?     | Invoicing and Three-way Match > Price tolerance | 0.786 |
| Rohan                  | Do you accept a letter of credit? (not covered)             | Invoicing > Resolving a hold                    | 0.642 |
| Rohan                  | What is the company policy on parental leave? (not covered) | Procurement Policy > Purpose and scope          | 0.585 |

The right excerpt ranked first for every answerable question, and the company and version filters held
(Meridian never saw Zenith terms and the other way round; 2025.3 never appeared).

Paraphrases (same run, as Rohan):

| Question                                      | Expected                                   | Score |
| --------------------------------------------- | ------------------------------------------ | ----- |
| How many approvals does a 15 lakh order need? | Approval matrix                            | 0.724 |
| How many days do we get to pay an invoice?    | Payment terms                              | 0.723 |
| Is the VL-14 covered by on-site warranty?     | Warranty and support                       | 0.848 |
| Who signs off a purchase of INR 12,00,000?    | Approval matrix (ranked below the cut-off) | 0.589 |
| Can we pay using a letter of credit?          | not covered                                | 0.613 |
| Is an LC accepted as a payment method?        | not covered                                | 0.657 |
| Do you offer bank guarantees?                 | not covered                                | 0.654 |
| How do I reset my password?                   | not covered                                | 0.485 |

Without the bge query prefix, scores were 0.02 to 0.04 higher across the board but the gap between
answerable and off-topic questions was smaller, so the prefix is kept.

## Decision

- bge-small-en-v1.5 gives compressed scores: relevant matches 0.68 to 0.87, off-topic questions up to
  about 0.66. The brief's starting values (0.80 / 0.65) assume a wider spread.
- `minScore` stays at **0.65**: the scripted "letter of credit" question (0.642) is answered "not found"
  without calling the model. Off-topic questions that score a little higher (an LC paraphrase at 0.657)
  reach the model, whose answer must cite an excerpt and say the question is answerable, so they still
  end as "not found".
- `highScore` is lowered from 0.80 to **0.67**: every clearly relevant match scored 0.677 or more, so 0.80
  would never give HIGH for the 15-lakh approval question. HIGH also needs the model to report that the
  answer is stated in so many words.
- Known limit: wording far from the documents ("signs off" for "approve") can fall below 0.65 and be
  answered "not found" with the offer to ask the account manager.
