# Storage, AI extraction and replay

- **Issue:** #4
- **Branch:** `hector/4-storage-extraction-replay`
- **Status:** Approved <!-- Approved by the user in the plan review for ticket 4 (2026-12-20). -->

## Goal

Documents go in, and saved, reconciled entries come out. An invoice file (PNG, JPEG or PDF) is stored and read by the model into fields, or a saved model response is replayed. The ticket 3 engine reconciles it, and the entry is saved in SQLite so it survives a restart.

A reviewer with no API key can run everything in replay mode. One clearly labelled simulated failure shows that a bad extraction becomes `failed` without stopping the batch. This covers PLAN.md ticket 4. It provides the storage behind demonstration check 5 (correction survives a restart), which ticket 6 completes.

## Domain Rules Applied

- **Rule 2:** "A missing or conflicting reference remains unresolved." A PO reference that the document doesn't print is extracted as `null`, never guessed, so the engine reports `PO_MISSING`.
- **Rule 3:** "Use integer USD cents." The model returns amounts as the printed text (`"24.00"`), and code converts them to cents with `parseCents`, with no floating point.
- **Rule 4:** "Identify duplicates by supplier ID and invoice number." Duplicates are detected across all stored entries, in the order they were first stored.

Every matching, calculation and status decision stays in `src/lib/reconcile/`.

## User Flow

None: back end and API only. The review queue UI is ticket 5.

## Data & AI Contract

- **Zod schema (`src/lib/extract/schema.ts`):** `InvoiceFields`. Every field is nullable:
  - `invoice_number`, `supplier_id`, `po_id`, `sku`
  - `quantity` (integer)
  - `unit_price` and `total` (amount text as printed)

  `toExtraction(fields)` returns the engine's `Extraction`:
  - a null `po_id` stays null
  - any other null field, or an amount `parseCents` rejects, gives `{failed: true, reason}`
- **Model call (`src/lib/extract/live.ts`):**
  - `client.messages.parse` with `output_config.format = zodOutputFormat(InvoiceFields)`
  - an `image` block (PNG/JPEG) or a `document` block (PDF), then the instruction text from `src/lib/extract/prompt.ts` (`PROMPT_VERSION = "extract-v1"`)
  - model from `MODEL_ID` (default: the model chosen in `docs/model-comparison.md`), `max_tokens` 4096, effort `low`, no sampling parameters
  - key from `MODEL_API_KEY`, passed explicitly, server only
- **Saved responses:** `fixtures/model-responses/<sha256>.extract.json` = `{task, model, prompt_version, created_at, source_file, stop_reason, usage, raw_response, parsed}`.
  - A hand-written simulated failure file has `"simulated": true` and an `error` instead.
- **Extraction result:** `{extraction, source: "live" | "replayed" | "simulated failure", model, prompt_version, raw_response, error}`.
- **SQLite (`data/app.db`):**
  - `documents`: id, sha256 unique, file_path, original_name, media_type, created_at
  - `extractions`: id, document_id, source, model, prompt_version, raw_response, parsed_fields, error, created_at
  - `entries`: id, submission_key unique (`import:<path>` or `upload:<uuid>`), file_name, document_id, extraction_id, current_fields, status, result, review_state (`pending`), review_note, created_at, updated_at
  - `corrections`: id, entry_id, field, old_value, new_value, note, status_before, status_after, created_at (created now, used in ticket 6)
- **Files:** `data/files/<sha256>.<ext>`.
- **API routes:**
  - `POST /api/import`: imports the fixture folders and returns `{entries, summary}`.
  - `POST /api/upload`: multipart field `file`; returns `{entry}`.
  - `GET /api/entries`: returns `{entries, summary}`.

## Edge Cases & Ambiguities

| Case | Behaviour |
| ---- | --------- |
| Unreadable file (not PNG/JPEG/PDF) | `failed`: "Unreadable file". No model call. The batch continues. |
| Live mode, no `MODEL_API_KEY` | `failed`: "AI unavailable: MODEL_API_KEY is not set". |
| API error (network, rate limit, 5xx) | `failed` with the error. The batch continues. Nothing is saved for replay. |
| Model refuses or output doesn't parse | `failed`: "Invalid model output". The raw response is saved. |
| Model returns null for a required field | `failed`: "Missing field: …". Never guessed. |
| Model returns null for `po_id` | Not a failure. The engine reports `unresolved` / `PO_MISSING`. |
| Replay mode, no saved response | `failed`: "No saved response for this file (replay mode)". |
| Simulated failure fixture | `failed`, labelled `simulated failure`, in both modes. |
| Batch import run again (same paths) | Updates the existing entries. No new invoices. |
| Identical bytes submitted again (e.g. `duplicate.png` = `clean.png`) | New entry. File and saved response are shared; the engine flags it `duplicate` (README Ambiguity 6, changed during implementation and approved by the user). |
| Same supplier + invoice number, different file | `duplicate` of the entry stored first. |

## UI Sections & States

None. API responses carry the `source` label (`live` / `replayed` / `simulated failure`) for ticket 5.

## Out of Scope

- Review queue UI (ticket 5), corrections and review history (ticket 6), discrepancy notes (ticket 7).
- OCR cross-checks, CSV export, deployment.
