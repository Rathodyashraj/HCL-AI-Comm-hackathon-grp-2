# AI-A buying assistant: evidence

Three real replies from `POST /api/ai/assistant` (signed in as rohan.mehta@meridian-ind.example,
`DEMO_TODAY=2026-11-25`, real `GEMINI_API_KEY`). Paste each JSON reply exactly as returned.

Model: `gemini-3.5-flash-lite` · Date captured: 9 Dec 2026 (app date `DEMO_TODAY=2026-11-25`)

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
{
  "sessionId": "eca8a334-6095-4a75-b792-9f0f9bdfac21",
  "interpretedRequirement": "20 each: laptops, monitors, docks, chairs; budget INR 16,00,000 before GST; needed by 16 Dec 2026; deliver to Pune office",
  "quantity": 20,
  "budget": 1600000,
  "budgetSource": "STATED",
  "recommendations": [
    {
      "sku": "VL-14",
      "productName": "Vertex Business Laptop 14",
      "category": "Laptops",
      "quantity": 20,
      "unit": "each",
      "unitPrice": 52700,
      "lineTotal": 1054000,
      "reason": "16 GB RAM, 512 GB SSD; 3-year on-site warranty",
      "availability": "IN_STOCK",
      "leadTimeDays": 3,
      "maxUnitPrice": null,
      "aboveLimitBy": null
    },
    {
      "sku": "CV-24",
      "productName": "ClearView 24 Monitor",
      "category": "Monitors",
      "quantity": 20,
      "unit": "each",
      "unitPrice": 8900,
      "lineTotal": 178000,
      "reason": "24 inch, IPS panel, 1920 x 1080 resolution, 3 years warranty",
      "availability": "IN_STOCK",
      "leadTimeDays": 3,
      "maxUnitPrice": null,
      "aboveLimitBy": null
    },
    {
      "sku": "DK-C1",
      "productName": "DockPro USB-C Dock",
      "category": "Docks",
      "quantity": 20,
      "unit": "each",
      "unitPrice": 7500,
      "lineTotal": 150000,
      "reason": "USB-C docking station, 100 W power delivery, 2 years warranty",
      "availability": "IN_STOCK",
      "leadTimeDays": 3,
      "maxUnitPrice": null,
      "aboveLimitBy": null
    },
    {
      "sku": "EL-T2",
      "productName": "ErgoLite Task Chair",
      "category": "Chairs",
      "quantity": 20,
      "unit": "each",
      "unitPrice": 6200,
      "lineTotal": 124000,
      "reason": "Ergonomic mesh-back, adjustable lumbar, 5 years warranty",
      "availability": "LOW_STOCK",
      "leadTimeDays": 10,
      "split": {
        "now": 12,
        "later": 8,
        "laterDate": "2026-12-05"
      },
      "maxUnitPrice": null,
      "aboveLimitBy": null
    }
  ],
  "orderSubtotal": 1506000,
  "withinBudget": true,
  "budgetDifference": 94000,
  "warnings": [
    "Only 12 in stock for ErgoLite Task Chair (EL-T2): 12 ship now, 8 in about 10 days (by 5 Dec 2026)."
  ],
  "unmatched": [],
  "clarifyingQuestion": null,
  "fallback": false,
  "catalogResults": []
}
```

## 2. Headsets under INR 3,000 (scenario 14)

Request (same chat, follows request 1, or a new chat):

> Add 20 headsets under INR 3,000 each.

Expected: no headset recommended; `unmatched` entry with HS-H200 at 3450, `aboveLimitBy` 450, quote
request needing the Procurement manager.

```json
{
  "sessionId": "eca8a334-6095-4a75-b792-9f0f9bdfac21",
  "interpretedRequirement": "20 each: laptops, monitors, docks, chairs, headsets (up to INR 3,000 each); budget INR 16,00,000 before GST; needed by 16 Dec 2026; deliver to Pune office",
  "quantity": 20,
  "budget": 1600000,
  "budgetSource": "STATED",
  "recommendations": [
    {
      "sku": "VL-14",
      "productName": "Vertex Business Laptop 14",
      "category": "Laptops",
      "quantity": 20,
      "unit": "each",
      "unitPrice": 52700,
      "lineTotal": 1054000,
      "reason": "16 GB RAM, 512 GB SSD, Intel Core i5 processor, 3-year on-site warranty",
      "availability": "IN_STOCK",
      "leadTimeDays": 3,
      "maxUnitPrice": null,
      "aboveLimitBy": null
    },
    {
      "sku": "CV-24",
      "productName": "ClearView 24 Monitor",
      "category": "Monitors",
      "quantity": 20,
      "unit": "each",
      "unitPrice": 8900,
      "lineTotal": 178000,
      "reason": "24-inch IPS panel, 1920 x 1080 resolution, HDMI, DisplayPort, USB-C",
      "availability": "IN_STOCK",
      "leadTimeDays": 3,
      "maxUnitPrice": null,
      "aboveLimitBy": null
    },
    {
      "sku": "DK-C1",
      "productName": "DockPro USB-C Dock",
      "category": "Docks",
      "quantity": 20,
      "unit": "each",
      "unitPrice": 7500,
      "lineTotal": 150000,
      "reason": "USB-C docking station with 100 W power delivery and multiple ports",
      "availability": "IN_STOCK",
      "leadTimeDays": 3,
      "maxUnitPrice": null,
      "aboveLimitBy": null
    },
    {
      "sku": "EL-T2",
      "productName": "ErgoLite Task Chair",
      "category": "Chairs",
      "quantity": 20,
      "unit": "each",
      "unitPrice": 6200,
      "lineTotal": 124000,
      "reason": "Ergonomic mesh-back with adjustable lumbar and 3D armrests",
      "availability": "LOW_STOCK",
      "leadTimeDays": 10,
      "split": {
        "now": 12,
        "later": 8,
        "laterDate": "2026-12-05"
      },
      "maxUnitPrice": null,
      "aboveLimitBy": null
    }
  ],
  "orderSubtotal": 1506000,
  "withinBudget": true,
  "budgetDifference": 94000,
  "warnings": [
    "Only 12 in stock for ErgoLite Task Chair (EL-T2): 12 ship now, 8 in about 10 days (by 5 Dec 2026)."
  ],
  "unmatched": [
    {
      "need": "headsets",
      "quantity": 20,
      "maxUnitPrice": 3000,
      "message": "No contract headsets is within your limit of INR 3,000 each. Closest: ClearTalk H200 Headset (HS-H200) at INR 3,450, INR 450 above the limit. A quote request needs the procurement manager's approval.",
      "closest": {
        "sku": "HS-H200",
        "productName": "ClearTalk H200 Headset",
        "unitPrice": 3450,
        "aboveLimitBy": 450
      },
      "quoteRequest": {
        "approver": "Procurement manager"
      }
    }
  ],
  "clarifyingQuestion": null,
  "fallback": false,
  "catalogResults": []
}
```

## 3. Paper with no quantity (scenario 15)

Request (new chat):

> Order paper for the Pune office.

Expected: `clarifyingQuestion` "How many boxes of paper does the Pune office need?", empty
`recommendations`.

```json
{
  "sessionId": "e1ed8d88-68f8-4b0e-af7f-b253f9240c1d",
  "interpretedRequirement": "paper for Pune office: quantity not given",
  "quantity": 0,
  "budget": null,
  "budgetSource": "NONE",
  "recommendations": [],
  "orderSubtotal": 0,
  "withinBudget": null,
  "budgetDifference": null,
  "warnings": [],
  "unmatched": [],
  "clarifyingQuestion": "How many boxes of paper does the Pune office need?",
  "fallback": false,
  "catalogResults": []
}
```

## Settings

| Setting                 | Value                                                                                                 |
| ----------------------- | ----------------------------------------------------------------------------------------------------- |
| Model calls per request | 2 (extract, choose); choose is skipped when no need has candidates                                    |
| Timeout / retry         | 8 s per call, one retry on invalid JSON, 429 or 5xx, then fallback                                    |
| Shortlist size          | 5 contract items per need (`business.ai.assistant.shortlistSize`)                                     |
| Near-limit rule         | closest item kept and flagged when at most 2% above the buyer's limit, else unmatched (`nearLimitBp`) |
| Session memory          | last 3 turns, 30 minutes, in memory                                                                   |
