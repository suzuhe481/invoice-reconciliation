# Reconciliation engine (no AI)

- **Issue:** #3
- **Branch:** `hector/3-reconciliation-engine`
- **Status:** Approved <!-- Approved by the user in the plan review for ticket 3 (2026-12-20). -->

## Goal

Implement every business rule in `task/invoices/domain.md` as pure TypeScript in `src/lib/reconcile/`. Given one extracted invoice, the reference tables and the invoices already processed, the engine returns a status, its findings, the matched PO and receipt, and the expected, billed and difference amounts in integer cents. A summary function totals a batch. It has no AI or database code, so every fixture's hand-checked answer in `fixtures/expected-results.json` runs as a unit test. It covers PLAN.md ticket 3 and the logic behind demonstration checks 1–4. Check 5 (correction) is covered at the engine level here; it is persisted in ticket 6.

## Domain Rules Applied

- **Rule 1:** a PO records the agreed SKU, quantity and unit price. A receipt records the quantity delivered. An invoice records what was billed.
- **Rule 2:** "Match using supplier ID and purchase-order ID. A missing or conflicting reference remains unresolved." Matching never uses amounts.
- **Rule 3:**
  - "Expected line amount equals ordered quantity times agreed unit price."
  - "Compare billed quantity with both ordered and received quantity."
  - Amounts are integer USD cents. There is no tax, partial billing, foreign exchange or payment terms.
- **Rule 4:**
  - "Identify duplicates by supplier ID and invoice number."
  - Difference = billed − expected. A positive difference is an overcharge.
  - "Do not total duplicates or unresolved matches as recoverable amounts."

## User Flow

None: back end only.

## Data & AI Contract

- **Types (`src/lib/reconcile/types.ts`):**
  - `ExtractedInvoice {invoice_number, supplier_id, po_id: string | null, sku, quantity, unit_cents, total_cents}`
  - `ExtractionFailure {failed: true, reason}`
  - `PurchaseOrder`, `Receipt`, `References`, `SeenInvoice {file_id, supplier_id, invoice_number}`
  - `Status`, `FindingCode`
  - `Finding`: a `code` plus a short tooltip `label` and the numbers behind it
  - `ReconciliationResult`
- **Functions:**
  - `reconcile(file_id, extraction, references, alreadySeen)` returns `ReconciliationResult`:
    - `status`, `findings`
    - `matched_po`, `matched_receipt`
    - `expected_cents`, `billed_cents`, `difference_cents`
    - `count_as_payable`, `duplicate_of`
  - `reconcileBatch(entries, references)` processes entries in order and builds `alreadySeen`.
  - `summarize(results)` returns `{counts, recoverable_cents, excluded_cents, excluded_file_ids}`.
  - `parseCents(text)`: `"24.00"` → `2400`, by string handling only.
- **SQLite, API routes, Zod schemas, model calls:** none.

## Edge Cases & Ambiguities

| Case | Behaviour |
| ---- | --------- |
| Extraction failed | `failed`. No amounts and no findings except the failure reason. |
| Same supplier + invoice number already processed | `duplicate`, with `DUPLICATE_OF` naming the first file. No match and no expected amount. |
| PO missing | `unresolved`, with `PO_MISSING`. Expected and difference are null. |
| PO not in the references | `unresolved`, with `PO_UNKNOWN`. |
| PO belongs to another supplier | `unresolved`, with `PO_SUPPLIER_CONFLICT`. |
| Amounts equal another PO's | Ignored. Matching uses IDs only. |
| Billed quantity ≠ received, difference 0 | `discrepant`, with `QTY_OVER/UNDER_RECEIVED` (README Ambiguity 1). |
| Invoice total ≠ qty × unit | `TOTAL_ARITHMETIC`. Billed = qty × unit (README Ambiguity 3). |
| Matched PO has no receipt | Received = 0, `matched_receipt` null (README Ambiguity 4). |
| Matched PO has several receipts | Their quantities are added up (README Ambiguity 5). |
| Several findings | All are listed, most important first: SKU, price, ordered quantity, received quantity, total arithmetic. |
| Negative difference (undercharge) | `discrepant`, but it doesn't count toward the recoverable total. |
| Money text with 3+ decimals, a sign or letters | `parseCents` returns null. It never rounds. |

## UI Sections & States

None. Each finding carries a short `label` that ticket 5 uses as its tooltip.

## Out of Scope

- AI extraction, storage, API routes and UI (tickets 4–6).
- Persisting corrections and their history (ticket 6).
