# Reconciliation engine (no AI): Implementation Plan

## Files to Create / Modify

| File | Create / Modify | Purpose |
| ---- | --------------- | ------- |
| `src/lib/reconcile/types.ts` | Create | Input, reference, finding and result types |
| `src/lib/reconcile/money.ts` | Create | `parseCents`: decimal text → integer cents by string handling |
| `src/lib/reconcile/findings.ts` | Create | One builder per finding code, each with its tooltip label |
| `src/lib/reconcile/reconcile.ts` | Create | `reconcile()`: status order, matching, calculations |
| `src/lib/reconcile/summary.ts` | Create | `reconcileBatch()` and `summarize()` |
| `src/lib/reconcile/index.ts` | Create | Public exports |
| `fixtures/extracted-invoices.json` | Create | Correct extractions transcribed by hand from the 7 documents (test inputs) |
| `fixtures/expected-results.json` | Modify | Hand-added `summary.excluded_cents` (30000) and the duplicate's `billed_cents` |
| `tests/reconcile.test.ts` | Create | Answer-key tests per fixture, the correction, the summary and edge cases |
| `tests/money.test.ts` | Create | `parseCents` cases |
| `tests/fixtures.test.ts` | Modify | Integrity checks for the new fixture and for `excluded_cents` |
| `README.md` | Modify | "Money and rounding", Ambiguities 4–5 |
| `ai-workflow/README.md`, `manifest.json` | Modify | Record the ticket 3 feature docs; no AI configuration changed |

## Server vs. Client Boundaries

Pure functions with no I/O. They import nothing from Node, the database or the model SDK, so the server (ticket 4) and the UI (ticket 5) can both use them.

## Persistence

None.

## Live / Replay Behaviour

None. The engine makes no model calls.

## Test Strategy

- **Vitest (`tests/`):**
  - Each fixture from `fixtures/extracted-invoices.json` runs through `reconcileBatch` in `processing_order`. Its result is compared field by field with `fixtures/expected-results.json`.
  - The correction's before and after states are compared with the key.
  - The summary is compared with the key's totals.
  - Edge cases use small inline records: unknown PO, SKU mismatch, under-quantities, no or several receipts, a failed extraction, status order, and an undercharge.
- **Manual check:** none. There is no UI in this ticket.
