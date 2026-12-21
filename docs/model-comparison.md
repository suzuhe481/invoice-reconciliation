# Model comparison (ticket 4)

**Question:** which model should read the invoices?

**Candidates:** `claude-haiku-5-5` and `claude-sonnet-5-5`.

**Method:** `pnpm compare-models` (`scripts/compare-models.ts`).
- Each model read all 7 fixture documents once: the 4 seed PNGs, the 2 added PNGs and the PDF.
- Both used the app's real prompt (`extract-v1`), Zod schema and settings: `max_tokens` 4096, effort `low`, no sampling parameters.
- Each output went through the app's own conversion to cents (`toExtraction`). It was compared field by field with `fixtures/extracted-invoices.json`, which was transcribed by hand from the documents in ticket 3. It is not model output, and it doesn't use `seed.json`'s answers.

Raw outputs, latency and token usage are in `fixtures/model-comparison.json` (run of 2026-12-21 UTC).

## Results

| Model | Fields correct | Invoices fully correct | Avg latency | Input tokens | Output tokens | Cost (7 invoices) |
|---|---|---|---|---|---|---|
| `claude-haiku-5-5` | 49/49 | 7/7 | 1853 ms | 15502 | 494 | $0.00180 |
| `claude-sonnet-5-5` | 49/49 | 7/7 | 903 ms | 15502 | 494 | $0.03594 |

The cost uses list prices per million tokens: Haiku $0.10 in / $0.50 out, Sonnet $2 / $10.

Both models:
- returned `po_id: null` for `missing-reference.png` ("Purchase order: (missing)") instead of guessing PO-1 or PO-2
- read the supplier-conflict invoice's `S2` correctly
- read the PDF correctly

## Decision

**`claude-haiku-5-5`** is the app's default (`MODEL_ID` overrides it).
- Accuracy is the same on every field.
- It costs about 1/20 as much.
- Latency doesn't matter for a review queue that processes documents one at a time.

**Limit:** 7 clean, rendered documents is a small sample. It shows that both models can read these layouts, not how they do on real scans. The engine's `TOTAL_ARITHMETIC` check, plus the reviewer corrections in ticket 6, are the safeguards against misreads.
