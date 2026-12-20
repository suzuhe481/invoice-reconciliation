# AI workflow used during this exercise

This file records the AI tools, models and configuration used to build the Invoice Reconciliation & Review Platform. It grows with each ticket. `manifest.json` in this folder holds the matching machine-readable records. Categories that weren't used are marked `not-used`.

## Tools and models

### Development time

| Tool | Version | Model | Settings changed |
|---|---|---|---|
| Claude Code (CLI) | 2.1.353 | `claude-opus-5-5` (Opus 5.5) | Defaults. Plan mode is used to get approval before code is written (see `CLAUDE.md`). |

Supporting tools: Node.js 24.13.1, pnpm 10.30.1, Next.js 16.5.3 (`create-next-app`), Vitest 5. Python 3.12 + Pillow 10.2 to run the starter's `render_invoices.py` for fixtures (ticket 2).

### Model integration inside the application

Not chosen yet. Ticket 4 compares `claude-haiku-5-5` and `claude-sonnet-5-5` on the seed invoices, then records the model ID, `max_tokens` and effort here and in `manifest.json`. No model calls exist yet. Ticket 3 (reconciliation engine) is plain TypeScript and added no AI configuration.

Environment variable names are in `ai-workflow/.env.example`: `MODEL_API_KEY` (server-only, kept in an uncommitted `.env.local`) and `MODEL_MODE` (`live` or `replay`, default `replay`).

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

Replay of saved model responses (`MODEL_MODE=replay`) arrives in ticket 4; the full instructions are written in ticket 8. No Claude Code hooks are configured. To re-render the fixture invoices: `bash scripts/render-fixtures.sh` (needs Pillow ≥ 10.1).

## Decisions and limitations

To be completed in ticket 8.
