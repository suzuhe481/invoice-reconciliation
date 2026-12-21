# Results: minimum demonstration checks

Expected values come from the hand-checked answer key, `fixtures/expected-results.json`, which was written from `task/invoices/domain.md` and `fixtures/reference-data.json` before the app existed and never from its output. Observed values come from two runs on 2026-12-20, both in replay mode with no API key:

- **Tests:** `pnpm test` on a fresh clone: 14 files, 178 tests, all passed. The tests named below compare the app's result with the answer key field by field.
- **App:** `pnpm dev` on the same fresh clone with no `.env.local` and no `data/`, then "Import invoices" (`POST /api/import`) and `GET /api/entries`. For check 5, the correction was made through `POST /api/entries/:id/corrections`, then the server was stopped, restarted and read again.

All amounts are integer USD cents.

## The five checks

| # | Check | Input | Expected (answer key) | Observed (app, replay) | Result | Evidence |
|---|---|---|---|---|---|---|
| 1 | A clean invoice matches the intended PO and receipt, and its amounts agree with the hand calculation | `task/invoices/images/clean.png` (INV-1, S1, PO-1) | `reconciled`; PO-1, RC-1; expected 5 × 2000 = 10000; billed 10000; difference 0; no findings | `reconciled`; PO-1, RC-1; expected 10000; billed 10000; difference 0; no findings | Pass | `tests/reconcile.test.ts` › "1. clean INV-1 matches PO-1 and RC-1 with no difference"; `tests/ingest.test.ts` › batch import in replay mode |
| 2 | The wrong unit price gives the expected discrepancy, linked to the invoice and the agreed price | `task/invoices/images/wrong-price.png` (INV-2, S1, PO-2) | `discrepant`; PO-2, RC-2; expected 10000; billed 5 × 2400 = 12000; difference **+2000**; `PRICE_MISMATCH` billed 2400 vs agreed 2000 | `discrepant`; PO-2, RC-2; expected 10000; billed 12000; difference 2000; `PRICE_MISMATCH` (2400 vs 2000). The expanded row shows the invoice image beside PO-2's record and the calculation. The replayed AI draft note cites INV-2, PO-2 and RC-2 | Pass | `tests/reconcile.test.ts` › "2. wrong price INV-2: expected 10000, billed 12000, difference 2000 against PO-2's price"; `tests/ingest.test.ts` › discrepancy notes in replay mode |
| 3 | The duplicate is flagged and kept out of totals that would count it as another payable invoice | `task/invoices/images/duplicate.png` (second INV-1 from S1) | `duplicate` of `clean`; `DUPLICATE_OF`; no expected amount or difference; `count_as_payable` false | `duplicate`; `DUPLICATE_OF` (original: `clean.png`); expected and difference empty; `count_as_payable` false; its 10000 is in the excluded total, not the recoverable total | Pass | `tests/reconcile.test.ts` › "3. the second INV-1 is a duplicate and is excluded from payable totals" |
| 4 | The missing PO reference stays unresolved, with no invented match and no unsupported expected amount | `task/invoices/images/missing-reference.png` (INV-3, no PO) | `unresolved`; `PO_MISSING`; matched PO, receipt, expected and difference all null; `count_as_payable` false | `unresolved`; `PO_MISSING`; matched PO, receipt, expected and difference all null; `count_as_payable` false. PO-1 and PO-2 have the same amounts and neither was picked | Pass | `tests/reconcile.test.ts` › "4. INV-3 with no PO stays unresolved with no invented match or expected amount" |
| 5 | Correcting an extracted field reruns reconciliation, updates the saved result, and survives a restart | `fixtures/invoices/clean-pdf.pdf` (INV-6), unit price misread as 25.80 (simulated) | Before: `discrepant`, billed 3 × 2580 = 7740, expected 7500, difference +240, `PRICE_MISMATCH` + `TOTAL_ARITHMETIC`. After correcting `unit_cents` 2580 → 2500: `reconciled`, billed 7500, difference 0. History: `unit_cents` 2580 → 2500, discrepant → reconciled | Test: before and after equal the answer key; history row equal; unchanged after closing and reopening the database. App: unit price set to 25.80 → `discrepant`, 7740, +240, `PRICE_MISMATCH` + `TOTAL_ARITHMETIC`; set back to 25.00 → `reconciled`, 7500, 0. After a server restart both history rows and the result were still there | Pass | `tests/corrections.test.ts` › "demo check 5: correcting INV-6's misread unit price" (4 tests, including "the correction and history survive a restart") |

**About check 5's misread.** The model read all seven fixture documents correctly (`docs/model-comparison.md`), so no real misread is available. The test simulates one: it changes the replayed INV-6 unit price to 25.80 before reconciliation, as the answer key describes. In the running app, INV-6 imports as `reconciled`; to see the same flow, edit its unit price to 25.80 and then back to 25.00 (README → "Using the app").

## Summary totals

| | Expected (answer key, 7 invoices) | Observed (app import, 8 files incl. simulated failure) | Result |
|---|---|---|---|
| Counts | reconciled 2, discrepant 2, unresolved 2, duplicate 1, failed 0 | reconciled 2, discrepant 2, unresolved 2, duplicate 1, failed 1 | Pass (the extra `failed` is the simulated failure, which isn't in the answer key) |
| Recoverable | 2000 (INV-2 only) | 2000 | Pass |
| Excluded | duplicate + INV-3 + INV-5 = 10000 + 10000 + 10000 | 30000 (duplicate, INV-3, INV-5) | Pass |

`tests/ingest.test.ts` › "summary equals the answer key's totals plus the one simulated failure" checks the same totals.

## Other cases

| Case | Expected | Observed | Result |
|---|---|---|---|
| INV-4 `qty-over-received.png`: billed 10, ordered 10, received 8 | `discrepant`, `QTY_OVER_RECEIVED`, difference 0 (Ambiguity 1) | Same | Pass |
| INV-5 `supplier-conflict.png`: S2 invoice citing S1's PO-1 | `unresolved`, `PO_SUPPLIER_CONFLICT`, no expected amount | Same | Pass |
| INV-6 `clean-pdf.pdf` (PDF input) | `reconciled`, PO-4, RC-4, 7500 | Same | Pass |
| `simulated-failure.png` | `failed`, labelled `simulated failure`, batch continues | `failed`, `simulated failure`, the other 7 still processed | Pass |
| Upload of a new image in replay mode | `failed`: "No saved response for this file (replay mode)" | Same | Pass |
| Mark reviewed without a note | Rejected | "A review note is required" | Pass |

## Failures not fixed

None. Every check above passed in both the test run and the app run.

## Limits of this evidence

These are seven fictional documents with two layouts, built for the exercise. Passing them shows that the rules in `domain.md` are applied to these cases and that saved real responses replay correctly. It says nothing about extraction accuracy or edge cases on real supplier invoices.
