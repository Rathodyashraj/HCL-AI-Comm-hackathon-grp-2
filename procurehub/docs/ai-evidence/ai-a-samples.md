# AI-A buying assistant: evidence

Three real replies from `POST /api/ai/assistant` (signed in as rohan.mehta@meridian-ind.example,
`DEMO_TODAY=2026-11-25`, real `GEMINI_API_KEY`). Paste each JSON reply exactly as returned.

Model: `<GEMINI_MODEL from backend/.env>` · Date captured: `<date>`

How the numbers are made: the model only (1) turns the text into needs and (2) picks one SKU per
need from a code-built shortlist with a one-line reason. It never sees prices. Code checks each
number the model copied (quantity, price limit, budget) against the buyer's own words, then
computes tier prices, totals, budget difference, split delivery and limit flags.
Amounts in the reply are whole rupees.

## 1. Pune request (scenario 13)

Request:

> We are setting up 20 new seats at the Pune office: a laptop, monitor, dock and chair for each. Budget 16 lakh before GST, needed by 16 Dec.

Expected: 4 items, `orderSubtotal` 1506000, `withinBudget` true, `budgetDifference` 94000,
EL-T2 `split` { now: 12, later: 8, laterDate: "2026-12-05" }.

```json
(paste reply)
```

## 2. Headsets under INR 3,000 (scenario 14)

Request (same chat, follows request 1, or a new chat):

> Add 20 headsets under INR 3,000 each.

Expected: no headset recommended; `unmatched` entry with HS-H200 at 3450, `aboveLimitBy` 450, quote
request needing the Procurement manager.

```json
(paste reply)
```

## 3. Paper with no quantity (scenario 15)

Request (new chat):

> Order paper for the Pune office.

Expected: `clarifyingQuestion` "How many boxes of paper does the Pune office need?", empty
`recommendations`.

```json
(paste reply)
```

## Settings

| Setting                 | Value                                                                                                 |
| ----------------------- | ----------------------------------------------------------------------------------------------------- |
| Model calls per request | 2 (extract, choose); choose is skipped when no need has candidates                                    |
| Timeout / retry         | 8 s per call, one retry on invalid JSON, 429 or 5xx, then fallback                                    |
| Shortlist size          | 5 contract items per need (`business.ai.assistant.shortlistSize`)                                     |
| Near-limit rule         | closest item kept and flagged when at most 2% above the buyer's limit, else unmatched (`nearLimitBp`) |
| Session memory          | last 3 turns, 30 minutes, in memory                                                                   |
