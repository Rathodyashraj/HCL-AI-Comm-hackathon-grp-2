# AI-B knowledge assistant (Ask ProcureHub): evidence

Real replies from `POST /api/ai/knowledge/ask` with a real `GEMINI_API_KEY`, `DEMO_TODAY=2026-11-25`,
after `npm run db:reset`. Paste each JSON reply exactly as returned. Retrieval settings and the
threshold tuning are in `retrieval-settings.md`.

Model: `gemini-3.5-flash-lite` · Date captured: 7 Dec 2026 (app date `DEMO_TODAY=2026-11-25`)

How an answer is made: the question (rewritten first if it is a follow-up) is embedded locally; SQL keeps
only approved documents in force for the caller's company and audience; the 5 closest excerpts go to the
model as numbered evidence. The model must answer only from them and cite excerpt numbers. Code checks
the citations, builds the sources and sets the confidence. Below 0.65 the model is not called at all.

The knowledge base is in `knowledge/`: 8 Markdown documents with front matter and the VL-14 datasheet
as a PDF (built by `npm run knowledge:pdf -w backend`).

| Document                                        | Version | Company  | Audience                 | In force on 25 Nov 2026      |
| ----------------------------------------------- | ------- | -------- | ------------------------ | ---------------------------- |
| Meridian Procurement Policy and Approval Matrix | 2026.2  | Meridian | Buyer, Approver, Finance | Yes                          |
| Meridian Procurement Policy and Approval Matrix | 2025.3  | Meridian | Buyer, Approver, Finance | No (expired 31 Mar 2026)     |
| Meridian Industries Trade Terms                 | 2026.1  | Meridian | Buyer, Approver, Finance | Yes                          |
| Zenith Textiles Trade Terms                     | 2025.4  | Zenith   | Buyer, Approver, Finance | Yes (Zenith only)            |
| Delivery and Goods Receipt                      | 2026.1  | Shared   | Buyer, Approver, Finance | Yes                          |
| Returns and Warranty                            | 2026.1  | Shared   | Buyer, Approver, Finance | Yes                          |
| Invoicing and Three-way Match                   | 2026.2  | Shared   | Buyer, Approver, Finance | Yes                          |
| Credit Limit Review Procedure                   | 2026.1  | Shared   | Staff only               | Never shown to company users |
| Vertex Business Laptop 14 Datasheet (PDF)       | 2026.1  | Shared   | Buyer, Approver, Finance | Yes                          |

## 1. Approval for INR 15 lakh (scenario 16)

Signed in as rohan.mehta@meridian-ind.example, new session.

> Who needs to approve an order of INR 15 lakh?

Expected: Department head, then Finance controller; `confidence` HIGH; `followUpRequired` false;
source "Meridian Procurement Policy and Approval Matrix", section "Approval matrix", version 2026.2
(never 2025.3).

```json
{
  "sessionId": "ebbf9605-42ba-4844-a9a4-520cdb3b439c",
  "question": "Who needs to approve an order of INR 15 lakh?",
  "standaloneQuestion": "Who needs to approve an order of INR 15 lakh?",
  "isFollowUp": false,
  "asOf": "2026-11-25",
  "filters": {
    "asOf": "2026-11-25",
    "company": "Meridian Industries Private Limited",
    "audiences": ["BUYER"],
    "documentTypes": [],
    "status": "APPROVED"
  },
  "answer": "An order of INR 15 lakh (which falls in the INR 5,00,001 to INR 25,00,000 range) requires two approvals in order: first the Department head, and then the Finance controller.",
  "confidence": "HIGH",
  "sources": [
    {
      "document": "Meridian Procurement Policy and Approval Matrix",
      "section": "Approval matrix",
      "version": "2026.2"
    }
  ],
  "followUpRequired": false,
  "notFound": false,
  "fallback": false,
  "retrieved": [
    {
      "excerpt": 1,
      "document": "Meridian Procurement Policy and Approval Matrix",
      "section": "Approval matrix",
      "version": "2026.2",
      "score": 0.677,
      "cited": true,
      "text": "Approvals depend on the order value excluding GST:\nOrder value (excluding GST) | Who approves\nUp to INR 50,000, all items on contract, within budget | No approval needed: the order is auto-approved and the purchase order is issued at once\nINR 50,001 to INR 5,00,000 | Department head\nINR 5,00,001 to INR 25,00,000 | Department head, then Finance controller\nAbove INR 25,00,000 | Department head, then Finance controller, then CFO\nFor example, an order of INR 15 lakh needs two approvals: the Department head first, then the Finance controller. An order above INR 25 lakh also needs the CFO as the third approver.\nApprovals happen in order. The second approver only sees the requisition after the first has approved it."
    },
    {
      "excerpt": 2,
      "document": "Meridian Procurement Policy and Approval Matrix",
      "section": "Approval timelines",
      "version": "2026.2",
      "score": 0.562,
      "cited": false,
      "text": "Each approver has 48 hours to decide. ProcureHub sends a reminder after 24 hours and marks the approval overdue after 48 hours. Approvers can approve, reject or send a requisition back to the buyer for changes. A rejection or a send-back must include a comment explaining why."
    },
    {
      "excerpt": 3,
      "document": "Invoicing and Three-way Match",
      "section": "Price tolerance",
      "version": "2026.2",
      "score": 0.552,
      "cited": false,
      "text": "The invoice price may be at most 1% above the purchase order price. An invoice line priced more than 1% above the purchase order puts the whole invoice on hold. For example, a dock billed at INR 7,650 against INR 7,500 on the purchase order is 2.0% above and goes on hold."
    },
    {
      "excerpt": 4,
      "document": "Invoicing and Three-way Match",
      "section": "Match results",
      "version": "2026.2",
      "score": 0.55,
      "cited": false,
      "text": "An invoice that passes both checks is Matched. It is Matched partial when part of the purchase order is still backordered. Only Matched and Matched partial invoices can be released for payment."
    },
    {
      "excerpt": 5,
      "document": "Meridian Procurement Policy and Approval Matrix",
      "section": "Conflicts of interest",
      "version": "2026.2",
      "score": 0.542,
      "cited": false,
      "text": "Nobody may approve their own requisition. If an approver raises a requisition, it goes to another approver with the same title."
    }
  ],
  "latencyMs": 1664
}
```

## 2. Follow-up: above 25 lakh

Same session as 1.

> and above 25 lakh?

Expected: `isFollowUp` true; `standaloneQuestion` like "Who needs to approve an order above INR 25 lakh?";
answer adds the CFO as the third approver; source version 2026.2.

```json
{
  "sessionId": "ebbf9605-42ba-4844-a9a4-520cdb3b439c",
  "question": "and above 25 lakh?",
  "standaloneQuestion": "Who needs to approve an order above 25 lakh?",
  "isFollowUp": true,
  "asOf": "2026-11-25",
  "filters": {
    "asOf": "2026-11-25",
    "company": "Meridian Industries Private Limited",
    "audiences": ["BUYER"],
    "documentTypes": [],
    "status": "APPROVED"
  },
  "answer": "For an order above INR 25,00,000, three approvals are required in order: first the Department head, then the Finance controller, and finally the CFO.",
  "confidence": "HIGH",
  "sources": [
    {
      "document": "Meridian Procurement Policy and Approval Matrix",
      "section": "Approval matrix",
      "version": "2026.2"
    }
  ],
  "followUpRequired": false,
  "notFound": false,
  "fallback": false,
  "retrieved": [
    {
      "excerpt": 1,
      "document": "Meridian Procurement Policy and Approval Matrix",
      "section": "Approval matrix",
      "version": "2026.2",
      "score": 0.731,
      "cited": true,
      "text": "Approvals depend on the order value excluding GST:\nOrder value (excluding GST) | Who approves\nUp to INR 50,000, all items on contract, within budget | No approval needed: the order is auto-approved and the purchase order is issued at once\nINR 50,001 to INR 5,00,000 | Department head\nINR 5,00,001 to INR 25,00,000 | Department head, then Finance controller\nAbove INR 25,00,000 | Department head, then Finance controller, then CFO\nFor example, an order of INR 15 lakh needs two approvals: the Department head first, then the Finance controller. An order above INR 25 lakh also needs the CFO as the third approver.\nApprovals happen in order. The second approver only sees the requisition after the first has approved it."
    },
    {
      "excerpt": 2,
      "document": "Meridian Procurement Policy and Approval Matrix",
      "section": "Approval timelines",
      "version": "2026.2",
      "score": 0.632,
      "cited": false,
      "text": "Each approver has 48 hours to decide. ProcureHub sends a reminder after 24 hours and marks the approval overdue after 48 hours. Approvers can approve, reject or send a requisition back to the buyer for changes. A rejection or a send-back must include a comment explaining why."
    },
    {
      "excerpt": 3,
      "document": "Meridian Industries Trade Terms",
      "section": "Taxes",
      "version": "2026.1",
      "score": 0.629,
      "cited": false,
      "text": "GST at 18% is added to the order value on every invoice. Supplier invoices must be valid GST tax invoices showing both GSTINs."
    },
    {
      "excerpt": 4,
      "document": "Meridian Procurement Policy and Approval Matrix",
      "section": "Conflicts of interest",
      "version": "2026.2",
      "score": 0.627,
      "cited": false,
      "text": "Nobody may approve their own requisition. If an approver raises a requisition, it goes to another approver with the same title."
    },
    {
      "excerpt": 5,
      "document": "Meridian Procurement Policy and Approval Matrix",
      "section": "Duplicate orders",
      "version": "2026.2",
      "score": 0.603,
      "cited": false,
      "text": "Before submitting, buyers are warned if a purchase order in the last 30 days has the same items, quantities and delivery location. Buyers must check that the new order is not a duplicate."
    }
  ],
  "latencyMs": 5404
}
```

## 3. Letter of credit (scenario 17)

Rohan, new session.

> Do you accept a letter of credit?

Expected: the not-found answer ("The approved documents don't cover this. Shall I send your question to
your account manager?"), `notFound` true, `followUpRequired` true, no sources. The model is not called
(top score 0.642 < 0.65).

```json
{
  "sessionId": "1da31770-ccb9-474d-8268-d27f4355f877",
  "question": "Do you accept a letter of credit?",
  "standaloneQuestion": "Do you accept a letter of credit?",
  "isFollowUp": false,
  "asOf": "2026-11-25",
  "filters": {
    "asOf": "2026-11-25",
    "company": "Meridian Industries Private Limited",
    "audiences": ["BUYER"],
    "documentTypes": [],
    "status": "APPROVED"
  },
  "answer": "The approved documents don't cover this. Shall I send your question to your account manager?",
  "confidence": "LOW",
  "sources": [],
  "followUpRequired": true,
  "notFound": true,
  "fallback": false,
  "retrieved": [
    {
      "excerpt": 1,
      "document": "Invoicing and Three-way Match",
      "section": "Resolving a hold",
      "version": "2026.2",
      "score": 0.642,
      "cited": false,
      "text": "Finance can query the supplier or ask for a credit note; the invoice stays on hold meanwhile. Only the Finance controller can accept a price variance, and the reason is recorded. Once accepted, the invoice can be released."
    },
    {
      "excerpt": 2,
      "document": "Meridian Procurement Policy and Approval Matrix",
      "section": "Conflicts of interest",
      "version": "2026.2",
      "score": 0.602,
      "cited": false,
      "text": "Nobody may approve their own requisition. If an approver raises a requisition, it goes to another approver with the same title."
    },
    {
      "excerpt": 3,
      "document": "Invoicing and Three-way Match",
      "section": "Match results",
      "version": "2026.2",
      "score": 0.596,
      "cited": false,
      "text": "An invoice that passes both checks is Matched. It is Matched partial when part of the purchase order is still backordered. Only Matched and Matched partial invoices can be released for payment."
    },
    {
      "excerpt": 4,
      "document": "Meridian Procurement Policy and Approval Matrix",
      "section": "Approval timelines",
      "version": "2026.2",
      "score": 0.591,
      "cited": false,
      "text": "Each approver has 48 hours to decide. ProcureHub sends a reminder after 24 hours and marks the approval overdue after 48 hours. Approvers can approve, reject or send a requisition back to the buyer for changes. A rejection or a send-back must include a comment explaining why."
    },
    {
      "excerpt": 5,
      "document": "Meridian Procurement Policy and Approval Matrix",
      "section": "Approval matrix",
      "version": "2026.2",
      "score": 0.582,
      "cited": false,
      "text": "Approvals depend on the order value excluding GST:\nOrder value (excluding GST) | Who approves\nUp to INR 50,000, all items on contract, within budget | No approval needed: the order is auto-approved and the purchase order is issued at once\nINR 50,001 to INR 5,00,000 | Department head\nINR 5,00,001 to INR 25,00,000 | Department head, then Finance controller\nAbove INR 25,00,000 | Department head, then Finance controller, then CFO\nFor example, an order of INR 15 lakh needs two approvals: the Department head first, then the Finance controller. An order above INR 25 lakh also needs the CFO as the third approver.\nApprovals happen in order. The second approver only sees the requisition after the first has approved it."
    }
  ],
  "latencyMs": 15
}
```

## 4. Payment terms per company (scenario 18)

> What are our payment terms?

As rohan.mehta@meridian-ind.example. Expected: Net 30, source "Meridian Industries Trade Terms".

```json
{
  "sessionId": "eb848872-a00a-4db5-9c4c-bb694d915733",
  "question": "What are our payment terms?",
  "standaloneQuestion": "What are our payment terms?",
  "isFollowUp": false,
  "asOf": "2026-11-25",
  "filters": {
    "asOf": "2026-11-25",
    "company": "Meridian Industries Private Limited",
    "audiences": ["BUYER"],
    "documentTypes": [],
    "status": "APPROVED"
  },
  "answer": "Meridian pays invoices Net 30, meaning payment is due 30 days after the invoice date. Invoices are paid only after they pass the three-way match.",
  "confidence": "HIGH",
  "sources": [
    {
      "document": "Meridian Industries Trade Terms",
      "section": "Payment terms",
      "version": "2026.1"
    }
  ],
  "followUpRequired": false,
  "notFound": false,
  "fallback": false,
  "retrieved": [
    {
      "excerpt": 1,
      "document": "Meridian Industries Trade Terms",
      "section": "Payment terms",
      "version": "2026.1",
      "score": 0.684,
      "cited": true,
      "text": "Meridian pays invoices Net 30: payment is due 30 days after the invoice date. An invoice dated 23 November 2026 is due on 23 December 2026. Invoices are paid only after they pass the three-way match."
    },
    {
      "excerpt": 2,
      "document": "Invoicing and Three-way Match",
      "section": "Due dates",
      "version": "2026.2",
      "score": 0.654,
      "cited": false,
      "text": "The due date is the invoice date plus the payment terms in your company's own trade terms."
    },
    {
      "excerpt": 3,
      "document": "Meridian Procurement Policy and Approval Matrix",
      "section": "Budget checks",
      "version": "2026.2",
      "score": 0.641,
      "cited": false,
      "text": "Every requisition is charged to one cost center. The remaining budget is the cost center's annual budget minus what has already been spent or committed. A requisition whose value (excluding GST) is above the remaining budget cannot be submitted. The budget is committed when the purchase order is issued, and checked again at the last approval."
    },
    {
      "excerpt": 4,
      "document": "Invoicing and Three-way Match",
      "section": "Match results",
      "version": "2026.2",
      "score": 0.64,
      "cited": false,
      "text": "An invoice that passes both checks is Matched. It is Matched partial when part of the purchase order is still backordered. Only Matched and Matched partial invoices can be released for payment."
    },
    {
      "excerpt": 5,
      "document": "Invoicing and Three-way Match",
      "section": "Three-way match",
      "version": "2026.2",
      "score": 0.626,
      "cited": false,
      "text": "Every invoice is matched against its purchase order and the goods received. Each invoice line is checked for price and quantity."
    }
  ],
  "latencyMs": 7464
}
```

As anand.kulkarni@zenith-tex.example. Expected: Net 45, source "Zenith Textiles Trade Terms".

```json
{
  "sessionId": "2719f5b2-6d9b-4780-917c-51de9f170add",
  "question": "What are our payment terms?",
  "standaloneQuestion": "What are our payment terms?",
  "isFollowUp": false,
  "asOf": "2026-11-25",
  "filters": {
    "asOf": "2026-11-25",
    "company": "Zenith Textiles Private Limited",
    "audiences": ["BUYER"],
    "documentTypes": [],
    "status": "APPROVED"
  },
  "answer": "Zenith pays invoices Net 45, which means payment is due 45 days after the invoice date. Invoices are paid only after they pass the three-way match.",
  "confidence": "HIGH",
  "sources": [
    {
      "document": "Zenith Textiles Trade Terms",
      "section": "Payment terms",
      "version": "2025.4"
    }
  ],
  "followUpRequired": false,
  "notFound": false,
  "fallback": false,
  "retrieved": [
    {
      "excerpt": 1,
      "document": "Zenith Textiles Trade Terms",
      "section": "Payment terms",
      "version": "2025.4",
      "score": 0.681,
      "cited": true,
      "text": "Zenith pays invoices Net 45: payment is due 45 days after the invoice date. Invoices are paid only after they pass the three-way match."
    },
    {
      "excerpt": 2,
      "document": "Invoicing and Three-way Match",
      "section": "Due dates",
      "version": "2026.2",
      "score": 0.654,
      "cited": false,
      "text": "The due date is the invoice date plus the payment terms in your company's own trade terms."
    },
    {
      "excerpt": 3,
      "document": "Invoicing and Three-way Match",
      "section": "Match results",
      "version": "2026.2",
      "score": 0.64,
      "cited": false,
      "text": "An invoice that passes both checks is Matched. It is Matched partial when part of the purchase order is still backordered. Only Matched and Matched partial invoices can be released for payment."
    },
    {
      "excerpt": 4,
      "document": "Invoicing and Three-way Match",
      "section": "Three-way match",
      "version": "2026.2",
      "score": 0.626,
      "cited": false,
      "text": "Every invoice is matched against its purchase order and the goods received. Each invoice line is checked for price and quantity."
    },
    {
      "excerpt": 5,
      "document": "Invoicing and Three-way Match",
      "section": "Overview",
      "version": "2026.2",
      "score": 0.625,
      "cited": false,
      "text": "How supplier invoices are checked and paid."
    }
  ],
  "latencyMs": 997
}
```

## 5. Datasheet from the PDF

Rohan, new session.

> What warranty does the VL-14 laptop have?

Expected: 3-year on-site warranty; source "Vertex Business Laptop 14 Datasheet", section
"Warranty and support" (from the PDF).

```json
{
  "sessionId": "2d104a8b-5966-4925-a5e6-ab3396b144a3",
  "question": "What warranty does the VL-14 laptop have?",
  "standaloneQuestion": "What warranty does the VL-14 laptop have?",
  "isFollowUp": false,
  "asOf": "2026-11-25",
  "filters": {
    "asOf": "2026-11-25",
    "company": "Meridian Industries Private Limited",
    "audiences": ["BUYER"],
    "documentTypes": [],
    "status": "APPROVED"
  },
  "answer": "The Vertex Business Laptop 14 (VL-14) comes with a 3-year on-site warranty starting from the delivery date. A technician will visit the delivery address within 3 working days of a confirmed fault, though accidental damage is not covered.",
  "confidence": "HIGH",
  "sources": [
    {
      "document": "Vertex Business Laptop 14 Datasheet",
      "section": "Warranty and support",
      "version": "2026.1"
    },
    {
      "document": "Returns and Warranty",
      "section": "Warranty periods",
      "version": "2026.1"
    }
  ],
  "followUpRequired": false,
  "notFound": false,
  "fallback": false,
  "retrieved": [
    {
      "excerpt": 1,
      "document": "Vertex Business Laptop 14 Datasheet",
      "section": "Warranty and support",
      "version": "2026.1",
      "score": 0.872,
      "cited": true,
      "text": "Every VL-14 comes with a 3-year on-site warranty from the delivery date. A technician visits the\ndelivery address within 3 working days of a confirmed fault. Accidental damage is not covered."
    },
    {
      "excerpt": 2,
      "document": "Vertex Business Laptop 14 Datasheet",
      "section": "Overview",
      "version": "2026.1",
      "score": 0.76,
      "cited": false,
      "text": "The Vertex Business Laptop 14 (SKU VL-14) is a 14-inch business laptop for office and hybrid\nwork. It is light enough to carry every day and sturdy enough for shared desks."
    },
    {
      "excerpt": 3,
      "document": "Returns and Warranty",
      "section": "Warranty periods",
      "version": "2026.1",
      "score": 0.743,
      "cited": true,
      "text": "Warranty starts on the delivery date:\n- Vertex Business Laptop 14 (VL-14): 3-year on-site warranty.\n- ClearView 24 Monitor (CV-24): 3 years.\n- DockPro USB-C Dock (DK-C1): 2 years.\n- ErgoLite Task Chair (EL-T2): 5 years.\n- ClearTalk H200 Headset (HS-H200): 2 years.\n- Other items: 1 year unless the product page says otherwise."
    },
    {
      "excerpt": 4,
      "document": "Vertex Business Laptop 14 Datasheet",
      "section": "Specifications",
      "version": "2026.1",
      "score": 0.675,
      "cited": false,
      "text": "Processor: Intel Core i5, 13th generation. Memory: 16 GB RAM. Storage: 512 GB SSD. Display: 14-\ninch full HD IPS, anti-glare. Weight: 1.4 kg. Battery: up to 10 hours of office use. Ports: 2 x USB-C\nwith charging and display output, 1 x USB-A, HDMI, headphone jack. Wireless: Wi-Fi 6 and\nBluetooth 5.3. Operating system: Windows 11 Pro."
    },
    {
      "excerpt": 5,
      "document": "Vertex Business Laptop 14 Datasheet",
      "section": "Docking and accessories",
      "version": "2026.1",
      "score": 0.655,
      "cited": false,
      "text": "The VL-14 works with the DockPro USB-C Dock (DK-C1) over a single USB-C cable for power, two\ndisplays, network and USB devices. The ClearView 24 Monitor (CV-24) connects through the dock."
    }
  ],
  "latencyMs": 2087
}
```

## 6. AI off (scenario 19, AI-B part)

With `AI_ENABLED=false` in `backend/.env` (restart the API), Rohan asks question 1 again.
Expected: `fallback` true, the most relevant excerpts quoted word for word, `confidence` LOW,
`followUpRequired` true, sources from policy 2026.2.

```json
{
  "sessionId": "8381ea2f-c1dd-4283-99ca-744aff459c7c",
  "question": "Who needs to approve an order of INR 15 lakh?",
  "standaloneQuestion": "Who needs to approve an order of INR 15 lakh?",
  "isFollowUp": false,
  "asOf": "2026-11-25",
  "filters": {
    "asOf": "2026-11-25",
    "company": "Meridian Industries Private Limited",
    "audiences": ["BUYER"],
    "documentTypes": [],
    "status": "APPROVED"
  },
  "answer": "The AI assistant is switched off, so here is what the approved documents say:\n• Meridian Procurement Policy and Approval Matrix (Approval matrix, version 2026.2): Approvals depend on the order value excluding GST:\nOrder value (excluding GST) | Who approves\nUp to INR 50,000, all items on contract, within budget | No approval needed: the order is auto-approved and the purchase order is issued at once\nINR 50,001 to INR 5,00,000 | Department head\nINR 5,00,001 to…\n• Meridian Procurement Policy and Approval Matrix (Approval timelines, version 2026.2): Each approver has 48 hours to decide. ProcureHub sends a reminder after 24 hours and marks the approval overdue after 48 hours. Approvers can approve, reject or send a requisition back to the buyer for changes. A rejection or a send-back must include a comment explaining why.",
  "confidence": "LOW",
  "sources": [
    {
      "document": "Meridian Procurement Policy and Approval Matrix",
      "section": "Approval matrix",
      "version": "2026.2"
    },
    {
      "document": "Meridian Procurement Policy and Approval Matrix",
      "section": "Approval timelines",
      "version": "2026.2"
    }
  ],
  "followUpRequired": true,
  "notFound": false,
  "fallback": true,
  "fallbackReason": "The AI assistant is switched off",
  "retrieved": [
    {
      "excerpt": 1,
      "document": "Meridian Procurement Policy and Approval Matrix",
      "section": "Approval matrix",
      "version": "2026.2",
      "score": 0.677,
      "cited": true,
      "text": "Approvals depend on the order value excluding GST:\nOrder value (excluding GST) | Who approves\nUp to INR 50,000, all items on contract, within budget | No approval needed: the order is auto-approved and the purchase order is issued at once\nINR 50,001 to INR 5,00,000 | Department head\nINR 5,00,001 to INR 25,00,000 | Department head, then Finance controller\nAbove INR 25,00,000 | Department head, then Finance controller, then CFO\nFor example, an order of INR 15 lakh needs two approvals: the Department head first, then the Finance controller. An order above INR 25 lakh also needs the CFO as the third approver.\nApprovals happen in order. The second approver only sees the requisition after the first has approved it."
    },
    {
      "excerpt": 2,
      "document": "Meridian Procurement Policy and Approval Matrix",
      "section": "Approval timelines",
      "version": "2026.2",
      "score": 0.562,
      "cited": true,
      "text": "Each approver has 48 hours to decide. ProcureHub sends a reminder after 24 hours and marks the approval overdue after 48 hours. Approvers can approve, reject or send a requisition back to the buyer for changes. A rejection or a send-back must include a comment explaining why."
    },
    {
      "excerpt": 3,
      "document": "Invoicing and Three-way Match",
      "section": "Price tolerance",
      "version": "2026.2",
      "score": 0.552,
      "cited": false,
      "text": "The invoice price may be at most 1% above the purchase order price. An invoice line priced more than 1% above the purchase order puts the whole invoice on hold. For example, a dock billed at INR 7,650 against INR 7,500 on the purchase order is 2.0% above and goes on hold."
    },
    {
      "excerpt": 4,
      "document": "Invoicing and Three-way Match",
      "section": "Match results",
      "version": "2026.2",
      "score": 0.55,
      "cited": false,
      "text": "An invoice that passes both checks is Matched. It is Matched partial when part of the purchase order is still backordered. Only Matched and Matched partial invoices can be released for payment."
    },
    {
      "excerpt": 5,
      "document": "Meridian Procurement Policy and Approval Matrix",
      "section": "Conflicts of interest",
      "version": "2026.2",
      "score": 0.542,
      "cited": false,
      "text": "Nobody may approve their own requisition. If an approver raises a requisition, it goes to another approver with the same title."
    }
  ],
  "latencyMs": 241
}
```

## 7. Second gate: an off-topic question just above the threshold

Rohan, new session.

> Is an LC accepted as a payment method?

The top excerpt scored 0.657, just above the 0.65 cut-off, so the model was called. It reported that the
excerpts do not answer the question, so code returned the not-found answer instead of guessing.
(The first try of this question met two HTTP 503 replies from Gemini; the assistant fell back to
quoting excerpts, as designed. The retry below reached the model.)

```json
{
  "sessionId": "bdd73432-5225-490f-ba28-30bf04960807",
  "question": "Is an LC accepted as a payment method?",
  "standaloneQuestion": "Is an LC accepted as a payment method?",
  "isFollowUp": false,
  "asOf": "2026-11-25",
  "filters": {
    "asOf": "2026-11-25",
    "company": "Meridian Industries Private Limited",
    "audiences": ["BUYER"],
    "documentTypes": [],
    "status": "APPROVED"
  },
  "answer": "The approved documents don't cover this. Shall I send your question to your account manager?",
  "confidence": "LOW",
  "sources": [],
  "followUpRequired": true,
  "notFound": true,
  "fallback": false,
  "retrieved": [
    {
      "excerpt": 1,
      "document": "Invoicing and Three-way Match",
      "section": "Match results",
      "version": "2026.2",
      "score": 0.657,
      "cited": false,
      "text": "An invoice that passes both checks is Matched. It is Matched partial when part of the purchase order is still backordered. Only Matched and Matched partial invoices can be released for payment."
    },
    {
      "excerpt": 2,
      "document": "Invoicing and Three-way Match",
      "section": "Resolving a hold",
      "version": "2026.2",
      "score": 0.614,
      "cited": false,
      "text": "Finance can query the supplier or ask for a credit note; the invoice stays on hold meanwhile. Only the Finance controller can accept a price variance, and the reason is recorded. Once accepted, the invoice can be released."
    },
    {
      "excerpt": 3,
      "document": "Invoicing and Three-way Match",
      "section": "Three-way match",
      "version": "2026.2",
      "score": 0.606,
      "cited": false,
      "text": "Every invoice is matched against its purchase order and the goods received. Each invoice line is checked for price and quantity."
    },
    {
      "excerpt": 4,
      "document": "Invoicing and Three-way Match",
      "section": "Overview",
      "version": "2026.2",
      "score": 0.603,
      "cited": false,
      "text": "How supplier invoices are checked and paid."
    },
    {
      "excerpt": 5,
      "document": "Meridian Procurement Policy and Approval Matrix",
      "section": "Budget checks",
      "version": "2026.2",
      "score": 0.596,
      "cited": false,
      "text": "Every requisition is charged to one cost center. The remaining budget is the cost center's annual budget minus what has already been spent or committed. A requisition whose value (excluding GST) is above the remaining budget cannot be submitted. The budget is committed when the purchase order is issued, and checked again at the last approval."
    }
  ],
  "latencyMs": 1406
}
```
