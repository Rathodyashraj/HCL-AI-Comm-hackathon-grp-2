---
title: Invoicing and Three-way Match
doc_type: PROCESS
version: '2026.2'
effective_date: '2026-04-01'
expiry_date: null
organization: null
audience: [BUYER, APPROVER, FINANCE]
---

# Invoicing and Three-way Match

How supplier invoices are checked and paid.

## Three-way match

Every invoice is matched against its purchase order and the goods received. Each invoice line is checked for price and quantity.

## Price tolerance

The invoice price may be at most 1% above the purchase order price. An invoice line priced more than 1% above the purchase order puts the whole invoice on hold. For example, a dock billed at INR 7,650 against INR 7,500 on the purchase order is 2.0% above and goes on hold.

## Quantity check

The quantity invoiced may not be more than the good units received (units received minus damaged units) that earlier invoices have not already billed. Otherwise the invoice goes on hold.

## Match results

An invoice that passes both checks is Matched. It is Matched partial when part of the purchase order is still backordered. Only Matched and Matched partial invoices can be released for payment.

## Resolving a hold

Finance can query the supplier or ask for a credit note; the invoice stays on hold meanwhile. Only the Finance controller can accept a price variance, and the reason is recorded. Once accepted, the invoice can be released.

## Due dates

The due date is the invoice date plus the payment terms in your company's own trade terms.
