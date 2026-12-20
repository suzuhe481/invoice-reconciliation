# Reconciliation engine (no AI): Tasks

Run the verification gates (`pnpm typecheck`, `pnpm lint`, `pnpm test`) at the end of every slice. This ticket has no UI, so the template's UI & Wiring slice is replaced by Tests & Docs.

## Slice 1: Data & Types

- [x] Types in `src/lib/reconcile/types.ts`: `ExtractedInvoice`, `ExtractionFailure`, `PurchaseOrder`, `Receipt`, `References`, `SeenInvoice`, `Status`, `Finding`, `ReconciliationResult`
- [x] `parseCents` / `formatCents` in `src/lib/reconcile/money.ts` (string handling, no floating point)
- [x] `fixtures/extracted-invoices.json` transcribed by hand from all 7 documents
- [x] `fixtures/expected-results.json`: hand-checked `excluded_cents` (30000) and the duplicate's `billed_cents`
- [x] Integrity tests for the new fixture data in `tests/fixtures.test.ts`; `tests/money.test.ts`

## Slice 2: Logic

- [x] Finding builders with tooltip labels (`findings.ts`)
- [x] `reconcile()`: status order failed → duplicate → unresolved → discrepant → reconciled; match by supplier ID + PO ID only
- [x] `reconcileBatch()` and `summarize()` (counts, recoverable, excluded)
- [x] No AI, database or file-system imports in `src/lib/reconcile/`

## Slice 3: Tests & Docs

- [x] `tests/reconcile.test.ts`: one test per fixture invoice against `fixtures/expected-results.json`, the correction before/after, summary totals, demonstration checks 1–4, edge cases
- [x] README: engine overview, "Money and rounding", Ambiguities 4–5
- [x] `ai-workflow/README.md` and `manifest.json`: ticket 3 docs recorded; no AI configuration changed
- [x] All verification gates pass
