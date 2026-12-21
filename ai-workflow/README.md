# AI workflow used during this exercise

This file records the AI tools, models and configuration used to build the Invoice Reconciliation & Review Platform. It grows with each ticket. `manifest.json` in this folder holds the matching machine-readable records. Categories that weren't used are marked `not-used`.

## Tools and models

### Development time

| Tool | Version | Model | Settings changed |
|---|---|---|---|
| Claude Code (CLI) | 2.1.353 | `claude-opus-5-5` (Opus 5.5) | Defaults. Plan mode is used to get approval before code is written (see `CLAUDE.md`). |

Supporting tools: Node.js 24.13.1, pnpm 10.30.1, Next.js 16.5.3 (`create-next-app`), Vitest 5. Python 3.12 + Pillow 10.2 to run the starter's `render_invoices.py` for fixtures (ticket 2).

### Model integration inside the application

| Task | Model | Parameters | Prompt | Where |
|---|---|---|---|---|
| Read one invoice (PNG/JPEG image block or PDF document block) into 7 fields | `claude-haiku-5-5` | `max_tokens` 4096, `output_config.effort` `low`, structured output via `messages.parse` + `zodOutputFormat`, no sampling parameters | `extract-v1` | `src/lib/extract/` |
| Draft a 2–4 sentence discrepancy note for a `discrepant` or `unresolved` entry from the verified findings JSON (text only, no image) | `claude-haiku-5-5` (same `MODEL_ID` override) | `messages.create`, `max_tokens` 2048, `output_config.effort` `low`, plain-text output, no sampling parameters | `note-v1` | `src/lib/notes/` |

How the model was chosen: `claude-haiku-5-5` and `claude-sonnet-5-5` were both run on all 7 fixture documents (`pnpm compare-models`). Both got 49/49 fields right, and Haiku cost about 1/20 as much. Details are in `docs/model-comparison.md`.

The model only transcribes and drafts notes. Amounts come back as printed text and are converted to cents in code. Matching, calculations, duplicates and status stay in `src/lib/reconcile/`.

Notes (ticket 7) are checked in code before they are shown (`src/lib/notes/validate.ts`). A note is rejected if it is empty, cites an invoice, PO, receipt or supplier ID that isn't in its input, or uses blaming words. A rejected or failed note is stored with its reason and never changes the status. Notes are saved and replayed as `fixtures/model-responses/<input-hash>.note.json`, where the hash covers the input and the prompt version. The four fixture notes were captured live with `pnpm capture --notes` on 2026-12-20 and read by hand. The insights panel uses no model.

Environment variable names are in `ai-workflow/.env.example`:
- `MODEL_API_KEY`: server-only, kept in an uncommitted `.env.local`
- `MODEL_MODE`: `live` or `replay`, default `replay`
- `MODEL_ID`: optional override

## Configuration files

All project configuration is at its normal location in the repository and is versioned in Git.

| Path | Kind | Purpose |
|---|---|---|
| `CLAUDE.md` | Agent instructions | Project rules for every Claude Code session: workflow, hard rules, verification gates |
| `PLAN.md` | Agent instructions / plan | Overall plan, architecture and ticket breakdown, read at the start of every session |
| `docs/features/_template/spec.md`, `plan.md`, `tasks.md` | Prompt / document templates | Spec, plan and task documents for tickets 3 and 4 |
| `docs/features/3-reconciliation-engine/` | Feature documents | Ticket 3's filled-in spec (approved in plan review), plan and tasks |
| `.claude/skills/generate-assignment-data/SKILL.md` | Skill (supplied, unchanged) | Invoked in ticket 2 to guide fixture preparation. Cases and expected results were written and checked by hand (see the README's "Test data") |
| `scripts/render-fixtures.sh` | Script | Runs the unchanged `render_invoices.py` on a temporary copy to render `fixtures/invoices/`. No model calls |
| `docs/features/4-storage-extraction-replay/` | Feature documents | Ticket 4's spec (approved in plan review), plan and tasks |
| `src/lib/extract/prompt.ts`, `schema.ts` | Application prompt + output schema | Extraction instruction (`extract-v1`) and the Zod schema the model must return |
| `src/lib/notes/prompt.ts`, `validate.ts` | Application prompt + output check | Discrepancy-note instruction (`note-v1`) and the code check on every drafted note |
| `scripts/compare-models.ts`, `scripts/capture.ts` | Scripts (live only) | Model comparison, and capture of replay responses into `fixtures/model-responses/` (`--notes`: notes only) |
| `.github/ISSUE_TEMPLATE/feature-epic.md` | Workflow template | Shape of each sprint ticket |
| `.github/pull_request_template.md` | Workflow template | Shape of each PR description |
| `.github/workflows/ci.yml` | CI | Checks the starter files are unchanged; runs typecheck, lint and test in replay mode with no API key |

User-level configuration: none copied yet. Ticket 8 reviews which user-level settings applied and adds sanitized excerpts.

## One workflow example

To be completed in ticket 8, using an entry from `docs/ai-corrections.md`.

## Reproduce or replay

```bash
pnpm install
pnpm test        # replay mode, no API key needed
pnpm dev         # http://localhost:3000
```

Replay is the default (`MODEL_MODE=replay`). It reads `fixtures/model-responses/` and needs no key. Start `pnpm dev`, then `curl -X POST localhost:3000/api/import`. To call the model live, put `MODEL_API_KEY` in `.env.local` and set `MODEL_MODE=live`. `pnpm capture` re-saves every response. The full instructions are written in ticket 8. No Claude Code hooks are configured. To re-render the fixture invoices: `bash scripts/render-fixtures.sh` (needs Pillow ≥ 10.1).

## Decisions and limitations

To be completed in ticket 8.
