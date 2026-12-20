# CLAUDE.md

Invoice Reconciliation & Review Platform: Junior AI Engineer take-home, Assignment B. One full-stack Next.js + TypeScript app.

## Start of every session

1. Read `PLAN.md`, the GitHub issue you are working on, and `task/invoices/domain.md`.
2. `domain.md` is the source of truth. If it disagrees with `PLAN.md`, follow `domain.md` and tell the user.
3. Never invent business rules. Record unclear points in the README's "Ambiguities" section.

## Workflow

- One ticket per session. Propose a plan and wait for the user's approval before writing code.
- Tickets 3 and 4 get full documents: copy `docs/features/_template/` to `docs/features/<issue-number>-<short-slug>/` and fill in `spec.md`, `plan.md` and `tasks.md`. Other tickets use the issue text as their plan.
- Don't write code while a `spec.md` says **Draft**. Only the user changes it to **Approved**.
- Work in slices from `tasks.md` and tick boxes as you go.
- Commit once per logical task: not one file at a time, and not one big commit at the end. Run `pnpm typecheck` before every commit so no broken state is committed.
- The user reviews the code before every commit. Commit and open a PR only after the user approves. Never merge; the user merges.
- Branch naming: `hector/<issue-number>-<short-slug>`.
- Create sprint tickets with `.github/ISSUE_TEMPLATE/feature-epic.md`.
- Write PR descriptions with `.github/pull_request_template.md`.
- CI (`.github/workflows/ci.yml`) must pass before the user merges.

## Hard rules

- **Never modify anything in `task/`.** It is the unchanged starter material. Put additions in `fixtures/`.
- **Money is integer cents.** Parse document amounts like `24.00` into `2400` with string handling, never floating-point math.
- **The model only extracts fields and drafts notes.** Matching, calculations, duplicate detection and status are plain TypeScript in `src/lib/reconcile/`, with no AI or database code.
- **Expected results live in `fixtures/expected-results.json`** and are checked by hand. Never generate them from the app's output.
- **Model calls run on the server only.** The key goes in `.env.local` as `MODEL_API_KEY`. Never set or export `ANTHROPIC_API_KEY`.
- Never read the answer fields in `task/invoices/seed.json` to produce results. The app must read the invoice documents.
- Label every AI result as `live`, `replayed` or `simulated failure`.
- Tests run in replay mode with no API key and never call the real model.
- **Use pnpm only** (`pnpm add`, `pnpm <script>`, `pnpm dlx`). Never use npm or npx, and never commit a `package-lock.json`.

## Every ticket, before asking for review

- Verification gates pass: `pnpm typecheck`, `pnpm lint`, `pnpm test` (set up in ticket 1).
- Update `ai-workflow/` (`README.md` and `manifest.json`) for any AI configuration, prompt or model setting added or changed.
- If you got something wrong and the user corrected it, add an entry to `docs/ai-corrections.md`: what was asked, what went wrong, how it was found and fixed.

## Path mapping

The starter pack's `tasks/invoices/` lives at `task/invoices/` in this repo. When the `generate-assignment-data` skill refers to `../../tasks/<task>/`, use `task/invoices/`.

## Time limit

The assessment has an eight-hour limit, including data preparation and documentation. Keep changes to the ticket's scope. If work can't be finished, stop and document what remains rather than expanding the ticket.
