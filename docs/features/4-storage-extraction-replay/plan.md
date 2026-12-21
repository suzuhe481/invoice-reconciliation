# Storage, AI extraction and replay: Implementation Plan

## Files to Create / Modify

| File | Create / Modify | Purpose |
| ---- | --------------- | ------- |
| `src/lib/extract/schema.ts` | Create | Zod `InvoiceFields`; `toExtraction()`, which converts amounts with the existing `parseCents` |
| `src/lib/extract/prompt.ts` | Create | Extraction instruction and `PROMPT_VERSION` |
| `src/lib/extract/document.ts` | Create | Media type from magic bytes; sha256 |
| `src/lib/extract/responses.ts` | Create | Read and write `fixtures/model-responses/<sha>.extract.json` |
| `src/lib/extract/live.ts` | Create | `messages.parse` call; saves the response |
| `src/lib/extract/index.ts` | Create | `extractDocument()`: mode switch, simulated failure, never throws |
| `src/lib/db/index.ts` | Create | `getDb()` / `closeDb()`, schema creation, `DATA_DIR` |
| `src/lib/references.ts` | Create | Loads POs and receipts from `fixtures/reference-data.json` |
| `src/lib/ingest.ts` | Create | `ingestFile`, `reconcileAll` (uses `reconcileBatch`), `importFixtures`, `listEntries` (uses `summarize`) |
| `src/app/api/import/route.ts`, `upload/route.ts`, `entries/route.ts` | Create | Route handlers (Node runtime) |
| `next.config.ts` | Modify | `serverExternalPackages: ["better-sqlite3"]` |
| `scripts/compare-models.ts`, `scripts/capture.ts` | Create | Live-only scripts: model comparison and replay capture |
| `fixtures/simulated-failure/simulated-failure.png` + its response file | Create | The labelled simulated failure |
| `fixtures/model-responses/*.extract.json` | Create | Real responses saved by `pnpm capture` |
| `docs/model-comparison.md` | Create | Comparison results and the choice |
| `tests/extract-schema.test.ts`, `document.test.ts`, `extract.test.ts`, `ingest.test.ts` | Create | Replay-mode tests |
| `README.md`, `ai-workflow/*` | Modify | Live/replay docs, ambiguities, model settings |

`src/lib/reconcile/` is not changed.

## Server vs. Client Boundaries

Everything in this ticket runs on the server: route handlers under `src/app/api/`, and `src/lib/extract`, `db` and `ingest`. The API key is read only in `live.ts` from `MODEL_API_KEY`. No client components are added.

## Persistence

- SQLite at `${DATA_DIR:-data}/app.db` (WAL mode), with tables created on first open.
- Files at `${DATA_DIR:-data}/files/<sha256>.<ext>`.
- One entry per submission (`submission_key`). One document row per sha256, shared by entries with identical bytes.
- Every extraction attempt is saved as a row. The entry points at the latest one, and `current_fields` holds the fields that were reconciled. Ticket 6 adds corrections on top.
- After each ingest, `reconcileAll()` recomputes every entry in id order, so duplicates and statuses are always consistent with what is stored.
- `pnpm reset` deletes `data/`.

## Live / Replay Behaviour

- `MODEL_MODE=replay` (the default):
  - reads `fixtures/model-responses/<sha256>.extract.json`
  - validates `raw_response` again with the same Zod schema
  - labels the result `replayed`
  - no API key and no network are needed
- `MODEL_MODE=live`:
  - calls the API
  - writes the response file (model ID, prompt version, timestamp, usage, raw text, parsed fields)
  - labels the result `live`
- A response file with `"simulated": true` is used in both modes and labelled `simulated failure`.

## Test Strategy

- **Vitest (`tests/`):**
  - schema conversion and failures
  - magic bytes
  - replay, missing-response and simulated-failure handling
  - live mode with no key fails without a network call
  - a full replay import of all fixtures, with each status and amount checked against `fixtures/expected-results.json`
  - the simulated failure doesn't stop the batch
  - re-import keeps the entry count
  - data persists after the DB is closed and reopened

  Tests use a temp `DATA_DIR` and `MODEL_MODE=replay`.
- **Manual check:**
  1. Run `pnpm reset && pnpm dev`, then `curl -X POST /api/import`.
  2. Restart the server and `curl /api/entries`.
  3. Upload one file with `curl -F file=@…`.
