# Storage, AI extraction and replay: Tasks

Run the verification gates (`pnpm typecheck`, `pnpm lint`, `pnpm test`) at the end of every slice.

## Slice 1: Data & Types

- [x] Zod `InvoiceFields` and `toExtraction()` (`src/lib/extract/schema.ts`)
- [x] Media type detection and sha256 (`src/lib/extract/document.ts`)
- [x] SQLite schema and `getDb()` / `closeDb()` (`src/lib/db/index.ts`), reference loader
- [x] Vitest: `extract-schema.test.ts`, `document.test.ts`

## Slice 2: AI Integration

- [x] Prompt and `PROMPT_VERSION`; live call via `messages.parse` + `zodOutputFormat`
- [x] Response files: save in live mode, read in replay mode
- [x] Failures are visible (unreadable file, no key, API error, invalid output, no saved response) and never thrown
- [x] Simulated failure fixture, labelled `simulated failure`
- [x] `scripts/compare-models.ts`: Haiku 5.5 vs Sonnet 5.5 on all 7 fixture invoices → `docs/model-comparison.md`
- [x] `scripts/capture.ts`: live import of all fixtures with the chosen model; responses saved
- [x] Vitest: `extract.test.ts`

## Slice 3: Ingest & Routes

- [x] `ingestFile`, `reconcileAll`, `importFixtures`, `listEntries`
- [x] `POST /api/import`, `POST /api/upload`, `GET /api/entries`
- [x] Vitest: `ingest.test.ts` against `fixtures/expected-results.json`, plus re-import and restart
- [x] Manual check with `pnpm dev` and curl
- [x] README (live/replay, ambiguities) and `ai-workflow/` updated
- [x] All verification gates pass

## Change during implementation

- [x] Entries keyed by submission instead of sha256: the seed `duplicate.png` is identical to `clean.png` (README Ambiguity 6, `docs/ai-corrections.md` #1)
