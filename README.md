# Invoice Reconciliation & Review Platform

Junior AI Engineer take-home, Assignment B. This README grows ticket by ticket; setup, architecture and the rest are completed in ticket 8.

## Test data

### Files

| Path | What it is |
|---|---|
| `task/invoices/` | Unchanged starter pack: `domain.md`, `seed.json`, the 4 seed invoice images, `render_invoices.py` |
| `fixtures/reference-data.json` | Purchase orders and receipts: seed PO-1/2 and RC-1/2 copied exactly, plus PO-3/4 and RC-3/4 |
| `fixtures/invoices-source.json` | Data used to render the 3 added invoices (same fields as `invoice.template.json`) |
| `fixtures/invoices/` | Rendered added invoices: `qty-over-received.png`, `supplier-conflict.png`, `clean-pdf.pdf` |
| `fixtures/expected-results.json` | Hand-checked answer key: one entry per invoice (7), the correction case, totals and the 5 reference cases |
| `scripts/render-fixtures.sh` | Renders `fixtures/invoices/` from `fixtures/invoices-source.json` |

### Cases

Amounts in integer cents. Processing order: the 4 seeds in seed order, then INV-4, INV-5, INV-6.

| File | Invoice | Supplier / PO | Billed | Expected | Difference | Status | Rule |
|---|---|---|---|---|---|---|---|
| `clean.png` | INV-1 | S1 / PO-1 | 5 × 2000 = 10000 | 10000 | 0 | reconciled | domain.md 2–3 |
| `wrong-price.png` | INV-2 | S1 / PO-2 | 5 × 2400 = 12000 | 10000 | +2000 | discrepant | domain.md 3–4, worked example |
| `duplicate.png` | INV-1 | S1 / PO-1 | – | – | – | duplicate of `clean` | domain.md 4 |
| `missing-reference.png` | INV-3 | S1 / none | 10000 | – | – | unresolved (PO missing) | domain.md 2 |
| `qty-over-received.png` | INV-4 | S2 / PO-3 | 10 × 1500 = 15000 | 15000 | 0 | discrepant (billed 10 > received 8) | domain.md 3, Ambiguity 1 |
| `supplier-conflict.png` | INV-5 | S2 / PO-1 (an S1 order) | 10000 | – | – | unresolved (supplier conflict) | domain.md 2 |
| `clean-pdf.pdf` | INV-6 | S1 / PO-4 | 3 × 2500 = 7500 | 7500 | 0 | reconciled | domain.md 2–3 |

Totals: reconciled 2, discrepant 2, unresolved 2, duplicate 1, failed 0. Recoverable total 2000 (INV-2 only). Excluded from totals: the duplicate, INV-3 and INV-5.

**Correction case (INV-6).** A simulated misread: the extraction reads the unit price as 25.80 (2580) instead of 25.00. Before the correction: billed 3 × 2580 = 7740, expected 7500, difference +240, findings `PRICE_MISMATCH` and `TOTAL_ARITHMETIC` (the printed total 7500 ≠ 7740), status discrepant. The reviewer corrects `unit_cents` from 2580 to 2500. After the correction: billed 7500, difference 0, status reconciled. History records `unit_cents` 2580 → 2500 and discrepant → reconciled.

**Five reference cases** (checked by hand, independently of the app): clean INV-1, wrong price INV-2, duplicate INV-1, missing reference INV-3, and the INV-6 correction. `fixtures/expected-results.json` → `reference_cases` says how each was checked.

### How the data was generated

- The added cases were written by hand with the `generate-assignment-data` skill's guidance: fixed rules, seed IDs kept, both layouts used, expected results kept separate. Nothing is random, so there is no seed.
- Images come from the **unchanged** `task/invoices/render_invoices.py`. The script renders every invoice in the `seed.json` next to it, so `scripts/render-fixtures.sh` copies `task/invoices/` to a temporary folder, replaces the copy's `seed.json` with `fixtures/invoices-source.json`, runs the copy, and copies the PNGs into `fixtures/invoices/`. INV-6's PNG is then saved as a single-page PDF with Pillow, with fixed PDF dates so re-rendering gives identical bytes. `task/` is never written to.
- The same script run on the original `seed.json` reproduces the four seed images pixel for pixel.
- `tests/fixtures.test.ts` checks the answer key's arithmetic and IDs against the reference data. It does not generate the answers.

To re-render (needs Python 3 and Pillow ≥ 10.1):

```bash
bash scripts/render-fixtures.sh
# without a system Pillow, using uv:
PYTHON="uv run --with pillow>=10.1 python" bash scripts/render-fixtures.sh
```

The fixtures show only that these fictional documents have known answers. They say nothing about model accuracy on real invoices.

## Reconciliation engine

`src/lib/reconcile/` holds every business rule as pure TypeScript, with no AI, database or file access. `reconcile()` checks the statuses in order, and the first that applies wins:

1. `failed`
2. `duplicate`: same supplier ID and invoice number as an invoice processed earlier.
3. `unresolved`: the PO is missing, unknown or belongs to another supplier. Matching uses supplier ID and PO ID only, never amounts.
4. `discrepant`: there is at least one finding.
5. `reconciled`

Expected = ordered quantity × agreed unit price. Billed = billed quantity × billed unit price. Difference = billed − expected.

Findings are listed most important first, and the first one is the tooltip. The order is `SKU_MISMATCH`, `PRICE_MISMATCH`, `QTY_OVER/UNDER_ORDERED`, `QTY_OVER/UNDER_RECEIVED`, then `TOTAL_ARITHMETIC`.

`summarize()` returns:
- counts per status
- the recoverable total: positive differences on discrepant invoices only
- the excluded total: billed amounts of duplicate and unresolved invoices

Duplicate and unresolved invoices keep `billed_cents` for display and for the excluded total only. They never get an expected amount or a difference.

Tests (`tests/reconcile.test.ts`) take their inputs from `fixtures/extracted-invoices.json`, transcribed by hand from each document. They check the results against the hand-checked `fixtures/expected-results.json`.

### Money and rounding

All amounts are integer USD cents. `parseCents()` (`src/lib/reconcile/money.ts`) turns document text into cents by string handling only. It splits on the decimal point, pads the fraction to two digits and joins the digits, so `"24.00"` → `2400` and `"$1,234.5"` → `123450`. Floating-point maths is never used. Every calculation is an integer multiplication or subtraction, so nothing is ever rounded. Text with more than two decimal places, a sign or other characters is rejected (`null`), never rounded.

## Ambiguities

1. **Billed quantity ≠ received quantity.** `domain.md` says to compare billed quantity with received quantity but names no status. Decision: `discrepant`, with a quantity finding, even when the amount difference is 0 (INV-4).
2. **Which copy is the duplicate.** The first one processed is treated as the original. The second `INV-1` from S1 (`duplicate.png`) is the duplicate.
3. **Invoice total ≠ quantity × unit price.** Not covered by `domain.md`. Decision: flag `TOTAL_ARITHMETIC` and use quantity × unit price as the billed amount. Only the "before" state of the INV-6 correction case depends on this.
4. **Matched PO with no receipt.** `domain.md` says to compare with the received quantity but doesn't cover a PO with no receipt. Decision: received quantity = 0 and `matched_receipt` is empty, so any billed quantity gives `QTY_OVER_RECEIVED` (discrepant). No fixture hits this case.
5. **Several receipts for one PO.** Not covered by `domain.md`. Decision: their quantities are added up and all receipt IDs are listed. No fixture hits this case.
