# Demo script (15 minutes)

Acceptance scenarios 1 to 19 in the order of the design document. Presenters: `<presenter 1>` (scenarios
1 to 7), `<presenter 2>` (8 to 12), `<presenter 3>` (13 to 19). Password for every account: `Demo@1234`.

## Before the demo (10 minutes earlier)

1. `backend/.env`: `GEMINI_API_KEY` set, `GEMINI_MODEL=gemini-3.5-flash-lite`, `AI_ENABLED=true`,
   `DEMO_TODAY=2026-11-25`.
2. `npm run ai:ping` prints "OK".
3. `npm run db:reset`, then `npm run dev`.
4. Optional rehearsal: `npm run demo:check` (all checks pass), then **`npm run db:reset` again** and restart
   `npm run dev`, because the check creates requisitions and receipts.
5. Open http://localhost:5173 in one browser window per presenter role (or use private windows) and zoom to 110%.
6. If Gemini answers with HTTP 503 or is slow (free tier), the assistants show their fallbacks: say so and
   ask again a few seconds later. The non-AI scenarios never depend on Gemini.

## 1 to 3. Registration and roles (3 minutes)

| #   | Do                                                                                                                                                                                                                                                                                  | Show                                                                                |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| 1   | `/register`. Company: legal name `Aurora Components Private Limited`, Private limited, GSTIN `29AAKCA1234B1Z5` (PAN and state fill in), address `12 MG Road, Bengaluru 560001`. Administrator: any name, a new email, mobile `9876543210`, password `Strong@123`. Review, Register. | "Your company is verified" (the simulated GST registry matched).                    |
| 1   | Register again with GSTIN `36ABCDE1234F1Z5` (Meridian's), PAN `ABCDE1234F`, Telangana.                                                                                                                                                                                              | "This GSTIN is already registered."                                                 |
| 2   | In step 1 type GSTIN `29AAKCA1234B1Z` (14 characters), then PAN `AAKCA9999B`.                                                                                                                                                                                                       | "GSTIN must be 15 characters; you entered 14." and the PAN mismatch message.        |
| 3   | Sign in as `rohan.mehta@meridian-ind.example`, `suresh.menon@…`, `neeraj.bhat@…`.                                                                                                                                                                                                   | Catalogue, Approvals and Invoices homes. As Rohan, open `/approvals`: the 403 page. |

## 4 to 7. Prices, cart and requisition (4 minutes) as Rohan

| #   | Do                                                                                                                                   | Show                                                                                                                             |
| --- | ------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| 4   | Catalogue, search `laptop`: VL-14 tiers. Sign in as `anand.kulkarni@zenith-tex.example` in another window.                           | Meridian 54,900 / 52,700 / 50,500; Zenith 55,900 / 53,900 / 51,900.                                                              |
| 5   | Add 20 each of VL-14, CV-24, DK-C1, EL-T2 (search each). Open the cart.                                                              | ₹15,06,000 + GST ₹2,71,080 = ₹17,77,080; "Only 12 in stock" for chairs. Product page VL-14 with quantity 50: ₹50,500 each.       |
| 6   | Create requisition: CC-PUN-IT, delivery `Meridian Pune office, Hinjewadi Phase 1, Pune 411057`, required by 16 Dec, a justification. | Budget ₹18,50,000 → ₹3,44,000; route Department head → Finance controller; chairs 12 now, 8 on 5 Dec. Submit: **REQ-2026-0457**. |
| 7   | Cart: VL-14 × 40, create requisition with the same details.                                                                          | Submit is blocked: "This order (INR 21,08,000) exceeds the remaining budget of INR 18,50,000 for CC-PUN-IT." Delete the draft.   |

## 8 to 12. Approvals, PO, receipt, invoices (4 minutes)

| #   | Do                                                                                              | Show                                                                                                                                                                                                   |
| --- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 8   | Suresh: Approvals, open REQ-2026-0457 (check cards), Approve. Kavita (`kavita.rao@…`): Approve. | After Suresh: still waiting, now with the Finance controller. After Kavita: PO **PO-MI-26-00795** issued; Rohan's bell shows it.                                                                       |
| 9   | Rohan: requisition of 6 × CV-24. Suresh: Reject without a comment, then with one.               | "Add a comment to say why you are rejecting this requisition."; then Rejected.                                                                                                                         |
| 10  | Rohan: requisition of 4 × EL-T2 (₹26,400). Submit.                                              | Auto-approved; PO issued at once.                                                                                                                                                                      |
| 11  | Rohan: Purchase orders → PO-MI-26-00795 → Record goods receipt: chairs received 12.             | Partly received, 8 backordered; damage deadline 48 hours. (Try 21: refused.)                                                                                                                           |
| 12  | Neeraj: Invoices.                                                                               | Tiles ₹17,22,092 / ₹15,41,552 / ₹1,80,540 / 23 Dec 2026; INV-26-7731 Matched, INV-26-7742 On hold +2.0% (open it: the reason), INV-26-7758 Matched partial. Kavita can Accept variance; Neeraj cannot. |

## 13 to 15. Buying assistant (2 minutes) as Rohan, Buying assistant page

| #   | Type                                                                                                                                        | Show                                                                                                  |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| 13  | We are setting up 20 new seats at the Pune office: a laptop, monitor, dock and chair for each. Budget 16 lakh before GST, needed by 16 Dec. | 4 items, ₹15,06,000, within budget, ₹94,000 under; chairs 12 now + 8 later. "Add all to requisition". |
| 14  | Add 20 headsets under INR 3,000 each.                                                                                                       | No match: ClearTalk H200 at ₹3,450 is ₹450 above the limit; quote request offer.                      |
| 15  | Order paper for the Pune office.                                                                                                            | Clarifying question: how many boxes.                                                                  |

## 16 to 18. Ask ProcureHub (2 minutes)

| #   | Ask                                                                            | Show                                                                                                                                                                                  |
| --- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 16  | (Rohan) Who needs to approve an order of INR 15 lakh? then: and above 25 lakh? | HIGH, Department head then Finance controller, source policy **v2026.2** (never the expired 2025.3); the follow-up adds the CFO. Point at the right panel: excerpts, scores, filters. |
| 17  | Do you accept a letter of credit?                                              | "The approved documents don't cover this…" with "Send to account manager".                                                                                                            |
| 18  | What are our payment terms? as Rohan, then as Anand.                           | Net 30 (Meridian terms) vs Net 45 (Zenith terms); neither sees the other's document.                                                                                                  |

## 19. AI off (1 minute)

Stop `npm run dev`, set `AI_ENABLED=false` in `backend/.env`, start again. As Rohan: the buying assistant shows
catalogue results with a friendly note; Ask ProcureHub quotes the approved excerpts; catalogue, cart and
requisitions work as before. Set `AI_ENABLED=true` again afterwards.

## Checked before submission

- `npm test`: 330 tests pass (unit, database, API, AI with a fake model).
- `npm run demo:check` on a fresh database with the real model: scenarios 1 to 18, 43 checks pass.
- Browser smoke test (Playwright, headless Chromium): registration validation, buyer journey from catalogue
  to requisition, approval, invoices, accept variance, documents, both assistants, the 403 page and a phone
  width; no JavaScript errors. Screenshots: `docs/screenshots/`.
