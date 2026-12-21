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

## Storage, AI extraction and replay

`src/lib/ingest.ts` runs one document through the pipeline:

1. Store the file as `data/files/<sha256>.<ext>`.
2. Have the model read it into fields (`src/lib/extract/`).
3. Save the attempt and the entry in SQLite (`data/app.db`).
4. Re-run the engine over every stored entry.

`data/` is git-ignored and survives restarts. `pnpm reset` deletes it.

**What the model does:** it transcribes seven fields: invoice number, supplier ID, PO ID, SKU, quantity, unit price and total.
- The call uses structured output (`messages.parse` with a Zod schema).
- Amounts come back as the printed text and are converted to cents in code with `parseCents`.
- A PO that isn't printed comes back as `null`, so the invoice stays unresolved.
- Any other missing field, or an amount that won't parse, makes the entry `failed` with a reason. Nothing is guessed.

**Model:** `claude-haiku-5-5` with `max_tokens` 4096, effort `low` and no sampling parameters. It was chosen over `claude-sonnet-5-5` in `docs/model-comparison.md`: both read all 49 fields correctly, and Haiku costs about 1/20 as much.

**Live and replay**

| | `MODEL_MODE=replay` (default) | `MODEL_MODE=live` |
|---|---|---|
| Model call | None; no API key needed | Calls the API with `MODEL_API_KEY` from `.env.local` (server only) |
| Responses | Reads `fixtures/model-responses/<sha256>.extract.json` | Writes that file: model ID, prompt version, timestamp, usage and the raw output |
| Label | `replayed` | `live` |

Replayed output is validated again with the same Zod schema, so a saved response is never trusted blindly. `fixtures/simulated-failure/simulated-failure.png` has a hand-written response file marked `"simulated": true`. It is labelled `simulated failure` in both modes and shows that a failed extraction doesn't stop the batch.

An entry is `failed` with a reason, and the batch carries on, when:
- the file is unreadable (not PNG, JPEG or PDF)
- there's no key in live mode
- the API returns an error
- the output is invalid
- replay mode has no saved response for the file

**API** (route handlers in `src/app/api/`):
- `POST /api/import`: imports `task/invoices/images/`, `fixtures/invoices/` and `fixtures/simulated-failure/`, in that order, with files sorted by name.
- `POST /api/upload`: one file, as multipart field `file`.
- `GET /api/entries`: all entries, summary totals, and the PO and receipt reference tables (so the UI can show the matched records).
- `GET /api/entries/:id/file`: the stored document of one entry, for the preview. The path comes from the database, never from the request.

**Re-capturing responses** (live, needs `MODEL_API_KEY` in `.env.local`):

```bash
pnpm compare-models   # both candidate models on every fixture -> fixtures/model-comparison.json
pnpm capture          # live batch import into a throwaway database; saves fixtures/model-responses/
```

## Review queue

The main page (`src/components/review-queue.tsx`) shows what the API returns. It decides nothing itself: every status, amount and finding comes from the engine. Formatting helpers are in `src/lib/queue/view.ts`.

- **Header:** a count per status, plus two totals:
  - **Recoverable:** the sum of positive differences on `discrepant` invoices only.
  - **Excluded:** the billed amounts of `duplicate` and `unresolved` invoices, which are never totalled as recoverable.

  `failed` entries have no amounts, so they appear only in the counts.
- **Actions:** "Import invoices" (`POST /api/import`) and "Upload invoice" (one PNG, JPEG or PDF, `POST /api/upload`).
- **Filter chips:** All, Reconciled, Discrepant, Unresolved, Duplicate, Failed.
- **Rows:**
  - Status icon: ✓ green reconciled, ✕ red discrepant, ? amber unresolved, ⧉ grey duplicate, ⚠ grey failed.
  - Tooltip: the engine's most important finding (its first one).
  - Invoice number, supplier, PO, billed, expected and difference. Unresolved and failed rows show "–" for amounts that were not calculated.
  - Source label: `live`, `replayed`, `simulated failure`, or `not sent to model` for an unreadable file.
  - Review state.
- **Expanded row** (click or Enter): the invoice preview beside the extracted fields (or the failure reason); the matched PO and receipt records, or why none were used; the calculation step by step in dollars and cents; every finding with its numbers; and the model and prompt version.

## Corrections and review history

A reviewer can fix a misread field in the expanded row. The server reruns the engine and saves the result. No model is called. The code is in `src/lib/corrections/`.

- **Edit a field:** "Edit" beside any extracted field takes a new value and an optional note.
  - `POST /api/entries/:id/corrections` with `{ field, value, note? }`.
  - Values go through the same checks as extracted ones. Amounts are parsed into integer cents by string handling (`parseCents`), so `24.005` or `abc` is rejected. A quantity must be a whole number of 0 or more. A blank PO reference means none is printed. Other text fields must not be blank. An unchanged value is rejected too.
- **Recheck:** every stored entry is reconciled again in its stored order, so duplicates and both totals update with the correction (domain.md rules 2–4).
- **Original kept:** the `extractions` row is never changed. Corrected fields show a "corrected" marker beside the struck-through original value.
- **History:** each correction is a `corrections` row with the field, old → new, the time, the note, and the status before → after. "Mark reviewed" is a row in the same table (`field = review_state`), so one list shows both, oldest last on screen.
- **Mark reviewed:** `POST /api/entries/:id/review` with `{ note }`. The note is required. The review state (`pending` → `reviewed`) is kept apart from the status: a reconciled invoice means "checks passed", not "approved".
- **Demo check 5** (`tests/corrections.test.ts`):
  1. The INV-6 PDF is read with the answer key's misread unit price (25.80). The entry matches `expected-results.json` → `corrections[0].before`.
  2. Correcting it to 25.00 gives `after` and the expected history row.
  3. Both are unchanged after the database is closed and reopened.
- **Limitation:** a `failed` extraction has no fields, so it can't be corrected by hand. Rerun the extraction instead.

## Ambiguities

1. **Billed quantity ≠ received quantity.** `domain.md` says to compare billed quantity with received quantity but names no status. Decision: `discrepant`, with a quantity finding, even when the amount difference is 0 (INV-4).
2. **Which copy is the duplicate.** The first one processed is treated as the original. The second `INV-1` from S1 (`duplicate.png`) is the duplicate.
3. **Invoice total ≠ quantity × unit price.** Not covered by `domain.md`. Decision: flag `TOTAL_ARITHMETIC` and use quantity × unit price as the billed amount. Only the "before" state of the INV-6 correction case depends on this.
4. **Matched PO with no receipt.** `domain.md` says to compare with the received quantity but doesn't cover a PO with no receipt. Decision: received quantity = 0 and `matched_receipt` is empty, so any billed quantity gives `QTY_OVER_RECEIVED` (discrepant). No fixture hits this case.
5. **Several receipts for one PO.** Not covered by `domain.md`. Decision: their quantities are added up and all receipt IDs are listed. No fixture hits this case.
6. **Reprocessing the same file vs. a duplicate.** The seed's `duplicate.png` is byte-for-byte identical to `clean.png`, so file identity (sha256) cannot decide what counts as a new invoice. Decision: every submission is its own entry, and `domain.md` rule 4 (supplier ID + invoice number) decides duplicates.
   - Re-running the batch import reprocesses the entries for the same paths and adds no new invoices.
   - Uploading a file again creates a new entry, which the engine flags as a duplicate.
   - Identical bytes share one stored file and one saved model response.

   This replaces PLAN.md's proposed "same file = reprocess the existing entry", which would have hidden the seed duplicate.
7. **Batch order.** The batch import processes the seed images, then the added fixtures, sorted by file name in each folder. "First processed" (Ambiguity 2) means first stored, so `clean.png` is the original and `duplicate.png` is the copy.
8. **Re-importing an entry with corrections.** Not covered by `domain.md`. Decision: the new extraction is saved as its own row, then each field's latest correction is applied over it again, so history and current fields stay consistent. A failed re-extraction stays failed.
9. **Correcting a reviewed entry.** Decision: the review state goes back to `pending` and the review note is cleared, because the review was made against other numbers. The earlier review stays in the history.
10. **Correcting a PO reference onto a missing-reference invoice.** Allowed as a reviewer correction (PLAN.md §9 #5) and recorded in history. The original extraction stays unresolved in the record. For example, setting INV-3's PO to PO-1 makes it `reconciled` (5 × 2000 = 10000, received 5).
