# AI workflow used during this exercise

This file records the AI tools, models and configuration used to build the Invoice Reconciliation & Review Platform. `manifest.json` in this folder holds the matching machine-readable records. Categories that weren't used are marked `not-used`.

## Tools and models

### Development time

| Tool | Version | Model | Settings changed |
|---|---|---|---|
| Claude Code (CLI) | 2.1.353 | `claude-opus-5-5` (Opus 5.5) | User-level `effortLevel: "high"`; `frontend-design` plugin enabled (see below). Otherwise defaults. Plan mode is used to get approval before code is written (see `CLAUDE.md`). |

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
| `docs/ai-corrections.md` | Correction log | Mistakes the AI made, how they were found and fixed; quoted in the LLM usage note |
| `docs/results.md` | Check results | The five minimum-demonstration checks: expected, observed, pass/fail |

### Sprint-board workflow

The work was split into GitHub issues, one per ticket (#1–#8 from `PLAN.md` §7, plus #9 for the npm → pnpm switch), each written with `.github/ISSUE_TEMPLATE/feature-epic.md`. For each ticket:

1. A new Claude Code session reads `CLAUDE.md`, `PLAN.md`, the issue and `domain.md`, then proposes a plan in plan mode. Nothing is written until the developer approves it.
2. Tickets 3 and 4 also get `docs/features/<n>-<slug>/spec.md`, `plan.md` and `tasks.md`; the spec stays **Draft** until the developer marks it Approved.
3. Work happens on `hector/<issue>-<slug>`. `pnpm typecheck`, `pnpm lint` and `pnpm test` must pass, and the developer reviews the diff before each commit.
4. The PR uses `.github/pull_request_template.md`. CI must pass, and the developer merges; Claude never merges.

### User-level configuration

Only these user-level Claude Code settings applied to this exercise. Sanitized excerpt of `~/.claude/settings.json` (the file holds nothing else relevant):

```json
{
  "enabledPlugins": {
    "frontend-design@claude-plugins-official": true
  },
  "effortLevel": "high"
}
```

- `effortLevel: "high"`: the reasoning effort for every development session.
- `frontend-design` (official plugin marketplace, skill `frontend-design:frontend-design`): design guidance used for the review queue UI (ticket 5). Restore with `/plugin install frontend-design@claude-plugins-official`.
- `~/.claude/CLAUDE.md` exists but is empty, so nothing is copied.
- Left out as unrelated or personal: session history, transcripts, caches, project memory and other plugins' data under `~/.claude/`. No secrets were in the copied settings, so nothing was redacted. The application's key is only in the uncommitted `.env.local`; `ai-workflow/.env.example` lists the variable names.

## One workflow example

Ticket 4 (storage, extraction and replay), from `docs/ai-corrections.md` #1.

1. **Task given to the AI:** plan ticket 4 following `PLAN.md` §9 #3: "Reprocessing the same file: treated as reprocessing the existing entry, not a new invoice."
2. **Output:** an approved design that keyed each entry by the file's sha256.
3. **How it was checked:** the first live `pnpm capture` run saved six responses for seven documents. Hashing the seed images showed that `duplicate.png` is byte-for-byte identical to `clean.png`, so the duplicate invoice would have been merged into the clean one and never flagged. That breaks demonstration check 3 and `domain.md` rule 4.
4. **Correction:** entries are keyed by submission (`import:<path>` or `upload:<uuid>`). Identical bytes still share one stored file and one saved response, and the engine decides duplicates by supplier ID + invoice number. The developer chose this option. It is README Ambiguity 6, and `tests/ingest.test.ts` checks the duplicate against the answer key.
5. **What changed in the workflow:** check assumptions about fixture data against the files themselves (hash, open, read) before designing around them.

## Reproduce or replay

```bash
pnpm install
pnpm test        # replay mode, no API key needed
pnpm dev         # http://localhost:3000
```

Replay is the default (`MODEL_MODE=replay`). It reads `fixtures/model-responses/` and needs no key. Open the app and click "Import invoices" (or `curl -X POST localhost:3000/api/import`). Results are labelled `replayed`, and the simulated failure `simulated failure`. Step-by-step usage is in the main README's "Using the app".

- **Live:** copy `ai-workflow/.env.example` to `.env.local`, set `MODEL_API_KEY` and `MODEL_MODE=live`, and restart. Results are labelled `live`.
- **Re-capture replay files:** `pnpm capture` (everything) or `pnpm capture --notes` (notes only); `pnpm compare-models` re-runs the model comparison.
- **Re-render the fixture invoices:** `bash scripts/render-fixtures.sh` (needs Pillow ≥ 10.1).
- **Restore the development setup:** install Claude Code, open this repo (it picks up `CLAUDE.md` and `.claude/skills/`), set `effortLevel` to `high` and install the `frontend-design` plugin as above. No hooks, subagents or MCP servers are configured.

## Decisions and limitations

- **Default setup on purpose.** One `CLAUDE.md`, one plan, one supplied skill and one plugin. No custom agents, hooks or MCP servers: the task didn't need them, and the brief gives them no credit.
- **Gates instead of trust.** Plan approval, Draft specs, the three verification commands, review before every commit and CI before every merge are where AI output got checked. The two entries in `docs/ai-corrections.md` were caught that way.
- **Hand-written answer key.** `fixtures/expected-results.json` was calculated by hand from `domain.md` and is never generated from the app, so the tests can catch the AI's own logic errors.
- **Replay first.** Every real response is saved with its model ID, prompt version and usage, so reviewers and CI run the full flow without a key. The cost is that replay only knows the committed documents.
- **Narrow model role.** The model only transcribes fields and drafts notes. Rules live in plain TypeScript where they can be tested; notes are checked in code before they are shown.
- **Model choice by measurement.** Haiku and Sonnet were compared on all seven fixtures (`docs/model-comparison.md`); both were 49/49, so the cheaper Haiku is the default.
- **Limitations:** the comparison covers only seven fictional documents; `effortLevel` and plugin settings are user-level, so another engineer must set them by hand; Claude Code's chat transcripts aren't included (the brief doesn't require them).
