# PLAN.md: Invoice Reconciliation & Review Platform

Starting plan for Assignment B, **AI Invoice Reconciliation & Review Platform**, from the Junior AI Engineer take-home (starter pack version 2026-10-02).

**For Claude, at the start of every session:** read this file, the ticket you are working on, and `task/invoices/domain.md`. `domain.md` is the source of truth for business rules. If this plan and `domain.md` disagree, follow `domain.md` and tell the developer. Never add business rules that aren't written there. Record unclear points in the README's "Ambiguities" section instead.

---

## 1. The assignment in short

Build a small accounts-payable review app for a fictional business:

1. Read supplier **invoice documents** (PNG/JPEG; PDF optional) with an AI model.
2. Match each invoice to the business's **purchase order** and **receipt records**.
3. Calculate expected amounts and differences **in code**.
4. Sort each invoice into a status and show it in a **review queue**.
5. Let a reviewer **correct** a misread field, rerun the checks, and keep the history.
6. Have the AI draft a short **discrepancy note** from the verified findings.

### Hard limits
- **Eight hours in total**, including test data (30–60 min), saving AI settings, and documentation. At eight hours, stop and document what is unfinished.
- Finish the required flow before any optional feature. Extra features and infrastructure earn no automatic credit.
- AI may write all of the code. The developer must check it and be able to explain it.

### How it is assessed
Functional thinking, technical execution, LLM use, creativity, communication. Their stated focus: correct matching, checked calculations, duplicate handling, unresolved references, and reviewer corrections.

---

## 2. Two changes from the first idea

### Change 1: an entry is **one invoice**, not three uploads

**First idea:** each entry needs three uploaded images: invoice, purchase order and receipt.

**What the brief says:** only invoices are documents. Purchase orders and receipts are the business's own **reference tables**, already stored as data (`task/invoices/seed.json`). The app reads the PO number printed on the invoice and looks up the matching records.

**Why this matters:**
- One required check is that an invoice with **no PO reference stays unresolved**. If a person attached the PO, the app would never face that situation.
- Matching would be done by the person uploading, not by the app.
- "Duplicate invoice" detection only makes sense as invoices arrive one by one.

**So:** an entry = one invoice document. The expanded row shows the matched PO and receipt records beside it.

### Change 2: **code** decides the status; AI reads and explains

**First idea:** the AI marks an entry approved or flagged.

**What the brief says:** calculate and match in code; use the model to extract fields and draft notes. A model judging money gives answers you can't verify.

**So:**
- **AI reads** the invoice into fields, and **drafts** the explanation note.
- **Code** validates, matches, calculates and picks the status.
- **A person** reviews, corrects and resolves.

The table design you wanted (icons, tooltips, expandable rows) stays. Only the source of the decision changes.

---

## 3. Data model

### Inputs
| Data | Where it comes from | Format |
|---|---|---|
| Invoices | `task/invoices/images/*.png`, plus added ones in `fixtures/invoices/` | PNG (one optional PDF) |
| Purchase orders | `seed.json` → `purchase_orders`, plus additions | JSON reference table |
| Receipts | `seed.json` → `receipts`, plus additions | JSON reference table |

### Rules (from `domain.md`, do not change)
1. **Match** by supplier ID **and** PO ID. A missing PO, unknown PO, or PO belonging to a different supplier → **unresolved**. Never match by amount alone.
2. **Expected amount** = ordered quantity × agreed unit price. Integer **cents** throughout.
3. **Compare billed quantity** with both the ordered and the received quantity.
4. **Difference** = billed − expected. Positive = overcharge.
5. **Duplicate** = same supplier ID + invoice number as an invoice already processed. The first one processed is the original.
6. Duplicates and unresolved invoices **never count** toward a recoverable total.
7. No tax, partial billing, foreign exchange or payment terms.

### Statuses and how they show in the table

Checked in this order; the first that applies wins.

| # | Status | Condition | Icon | Example tooltip (3–4 words) |
|---|---|---|---|---|
| 1 | `failed` | File unreadable, AI unavailable, or output invalid | ⚠ grey | "Extraction failed – retry" |
| 2 | `duplicate` | Supplier + invoice number already seen | ⧉ grey | "Duplicate of INV-1" |
| 3 | `unresolved` | PO missing, unknown or conflicting | ? amber | "Missing PO reference" |
| 4 | `discrepant` | Any amount or quantity difference | ✕ red | "Unit price too high" |
| 5 | `reconciled` | Everything matches | ✓ green | "Matches PO and receipt" |

**Severity:** red = a money or quantity difference to act on; amber = needs information before checking is possible; grey = not counted (duplicate or failed); green = fine.

A `discrepant` row can have several findings (for example a price difference **and** a quantity short of the receipt). The tooltip shows the most important one; the expanded row lists all of them.

**Review state** is stored separately from the status: `pending` → `reviewed` (with a reviewer note). A reconciled invoice is "checks passed", not "approved by a person".

### Findings (code-generated)
Each finding has a `code`, a short label for the tooltip, and the numbers behind it:

| Code | Meaning |
|---|---|
| `PRICE_MISMATCH` | Billed unit price ≠ agreed unit price |
| `QTY_OVER_ORDERED` / `QTY_UNDER_ORDERED` | Billed quantity ≠ ordered quantity |
| `QTY_OVER_RECEIVED` / `QTY_UNDER_RECEIVED` | Billed quantity ≠ received quantity |
| `SKU_MISMATCH` | Billed item ≠ ordered item |
| `TOTAL_ARITHMETIC` | Invoice's own total ≠ its quantity × unit price |
| `PO_MISSING` / `PO_UNKNOWN` / `PO_SUPPLIER_CONFLICT` | Reasons for `unresolved` |
| `DUPLICATE_OF` | Reason for `duplicate` |

`TOTAL_ARITHMETIC` checks the invoice against itself. It also catches many AI misreads, because a misread number usually breaks the multiplication.

---

## 4. Architecture

**One Next.js app (TypeScript), full stack.** The browser never sees the API key. Route handlers are the backend.

```
Browser (review queue)
   │  fetch
Next.js route handlers  ── src/app/api/...
   │
   ├─ src/lib/extract/    AI call: document → fields (Zod-validated), live or replay
   ├─ src/lib/reconcile/  pure functions: match, calculate, findings, status
   ├─ src/lib/notes/      AI call: findings → draft discrepancy note
   ├─ src/lib/db/         SQLite access
   └─ data/               app.db and stored uploaded files (git-ignored)
```

Keep `src/lib/reconcile/` free of AI and database code so it can be unit-tested directly.

### Technology choices
| Need | Choice | Why |
|---|---|---|
| App | Next.js (App Router) + TypeScript | Frontend and backend in one place |
| AI | Anthropic TypeScript SDK (`@anthropic-ai/sdk`) | Reads images and PDFs directly |
| Structured AI output | Zod + SDK structured outputs (`messages.parse` + `zodOutputFormat`) | The response is validated against the schema; failures become `failed` |
| Storage | SQLite (`better-sqlite3`) plus files on disk | Survives restarts; one file; easy to reset |
| Tests | Vitest | Rules and the five demonstration checks |
| Styling | Tailwind (or your preference) | Speed |
| Package manager | pnpm | Fast installs; strict lockfile |

**Storage note:** browser `localStorage` is not enough. Records must be on the server so restarts keep them and the backend can rerun reconciliation. SQLite gives that without running a database server. Add a `pnpm reset` script that deletes `data/` for clean demos.

### Model
**Not chosen yet.** Decide in ticket 4 by running the seed invoices through two candidates:

| Candidate | Price per million tokens (input / output) | Notes |
|---|---|---|
| `claude-haiku-5-5` | $0.10 / $0.50 | Built for extraction; likely enough for clean invoices |
| `claude-sonnet-5-5` | $2 / $10 | Fallback if Haiku misreads fields |

One 950×650 invoice image ≈ 816 input tokens, so a full run of eight invoices costs fractions of a cent on either model. Record the choice, why, and the parameters used (model ID, `max_tokens`, effort) in `ai-workflow/manifest.json`. Haiku 5.5's docs say not to set `temperature`, `top_p` or `top_k`.

**API key:** ask the hiring team for model access first. Put the key in an uncommitted `.env.local` as `MODEL_API_KEY`. Don't export `ANTHROPIC_API_KEY` in your shell: Claude Code would bill the API instead of your Pro plan.

### Live and replay modes
- `MODEL_MODE=live`: call the API and save each raw response to `fixtures/model-responses/<file-sha256>.<task>.json`, with model ID, timestamp and prompt version.
- `MODEL_MODE=replay`: read those saved files and make no API calls. A reviewer can run the whole app **without an API key**.
- The UI labels every result `live`, `replayed`, or `simulated failure`.

---

## 5. UI

### Queue (main page)
- **Header:** counts per status, plus "recoverable total" (discrepant overcharges only) and "excluded" (duplicates + unresolved).
- **Actions:** "Import invoices" (processes the fixtures folder) and "Upload invoice" (one PNG/JPEG/PDF).
- **Filters:** status chips (All, Reconciled, Discrepant, Unresolved, Duplicate, Failed).
- **Table rows:** icon + tooltip · invoice number · supplier · PO · billed · expected · difference · source (live/replayed) · review state.

### Expanded row
1. **Invoice preview** (image or PDF) beside the **extracted fields**.
2. **Matched records:** the PO and receipt rows used, or why none could be used.
3. **Calculation:** expected vs billed, shown step by step.
4. **Findings list** (from code) and the **AI-drafted note**, clearly labelled as AI-drafted.
5. **Correct a field:** edit → rerun reconciliation → save. The original extraction stays visible.
6. **History:** each correction (field, old → new, when, reviewer note) and the status before and after.
7. **Mark reviewed** with a note.

UI choices (colours, layout, components) can be changed in tickets before they start.

---

## 6. Repository layout

```
invoice-reconciliation/
├── PLAN.md                   this file (committed; recorded in the manifest)
├── README.md                 setup, architecture, decisions, ambiguities, limitations, time spent
├── CLAUDE.md                 project instructions for Claude sessions
├── .claude/skills/generate-assignment-data/SKILL.md   supplied skill, unchanged
├── .github/                  feature-epic issue template, PR template, workflows/ci.yml
├── pack-version.json         starter pack version, unchanged
├── task/invoices/            original starter files, UNCHANGED
├── fixtures/
│   ├── reference-data.json   seed POs/receipts + additions
│   ├── invoices/             added invoice images (+ optional PDF)
│   ├── invoices-source.json  data used to render the added invoices
│   ├── expected-results.json hand-checked answers, separate from app output
│   └── model-responses/      saved real AI responses, for replay
├── ai-workflow/              README.md, manifest.json, .env.example (completed)
├── docs/
│   ├── features/_template/   spec.md, plan.md, tasks.md templates
│   ├── features/<issue>-<slug>/  filled-in copies (tickets 3 and 4 only)
│   ├── ai-corrections.md     AI mistakes found and how they were fixed
│   ├── results.md            minimum-demonstration results table
│   └── walkthrough.md        presentation (or link to recording)
├── src/
├── tests/
└── data/                     runtime database + stored files (git-ignored)
```

**In the first commit, before any ticket:** the starter files (`tasks/invoices/` → `task/invoices/`, `ai-workflow/`, `pack-version.json`, the skill), plus `PLAN.md`, `CLAUDE.md`, `.gitignore` and the feature templates. That commit is the record of the unchanged originals.

**Never commit:** `.env.local`, API keys, `data/`, the HTML brief (it contains the hiring team's notes), or your private analysis notes.

---

## 7. Tickets

Each ticket runs in its own Claude session, with the plan approved by the developer before coding. After the developer reviews the code, Claude commits and opens a PR; the developer merges it before the next ticket.

- **Full spec/plan/tasks documents:** tickets 3 and 4 only. Other tickets use the ticket text as their plan.
- **Every ticket ends with:** tests passing, and one line in `ai-workflow/` noting any AI configuration added or changed.
- **Note AI mistakes as they happen** in `docs/ai-corrections.md`. The submission needs at least one.
- **Pre-sprint:** GitHub issue #9 switches the package manager from npm to pnpm and runs before ticket 1.

| # | Ticket | Hours | Depends on |
|---|---|---|---|
| 1 | Project setup | 0.5 | – |
| 2 | Test data and expected results | 0.75 | 1 |
| 3 | Reconciliation engine (no AI) | 1.0 | 2 |
| 4 | Storage, AI extraction and replay | 1.5 | 3 |
| 5 | Review queue UI | 1.25 | 4 |
| 6 | Corrections and review history | 0.75 | 5 |
| 7 | Discrepancy notes and insights | 0.5 | 4 |
| 8 | Submission package | 1.25 | all |
| | **Total** | **7.5** (+0.5 spare) | |

---

### Ticket 1: Project setup
**Goal:** an empty app that runs, built around the files already committed.

**Already in the first commit:** starter files, `PLAN.md`, `CLAUDE.md`, `.gitignore`, `docs/features/_template/`, and the skill. Don't recreate or overwrite them.

- Scaffold the Next.js + TypeScript app **into the existing folder** with `pnpm create next-app`. Use a temporary folder and copy across if the generator refuses a non-empty directory. Keep the existing `.gitignore` and add any generator entries to it.
- Add Vitest, Zod, `@anthropic-ai/sdk`, `better-sqlite3` with `pnpm add`.
- Set `"packageManager": "pnpm@10.30.1"` in `package.json` (CI reads the pnpm version from it). pnpm 10 blocks dependency build scripts by default, so allow the `better-sqlite3` native build with `"pnpm": { "onlyBuiltDependencies": ["better-sqlite3"] }`.
- Scripts: `dev`, `test` (`vitest run`, so it doesn't wait in watch mode), `typecheck`, `lint`, `reset` (deletes `data/`).
- Commit `pnpm-lock.yaml`; CI installs with `pnpm install --frozen-lockfile`, which needs it.
- Rename `ai-workflow/README.template.md` → `README.md` and `manifest.template.json` → `manifest.json`. Start filling in development tools and models, and record `PLAN.md`, `CLAUDE.md`, the templates and the skill as configuration files.
- `ai-workflow/.env.example`: `MODEL_API_KEY=` and `MODEL_MODE=replay`.
- Create an empty `docs/ai-corrections.md` with a short header.

**Done when:** `pnpm dev` shows a placeholder page; `pnpm typecheck`, `pnpm lint` and `pnpm test` (one passing test) all pass; CI passes on this PR; and `git diff <first-commit> -- task/ pack-version.json .claude/` shows no changes.

---

### Ticket 2: Test data and expected results
**Goal:** 6–8 invoices with answers checked by hand **before** any app code exists.

- Keep the four seed invoices and their expected results.
- Add 2–4 invoices plus any POs/receipts they need in `fixtures/reference-data.json`. Suggested cases (**check every number by hand**):

  | New invoice | Case | Expected |
  |---|---|---|
  | INV-4 → PO-3 (10 × 1,500 ordered, 8 received) | Bills 10 × 1,500 | Expected 15,000, difference 0, but quantity is over received → `discrepant` (see Ambiguities) |
  | INV-5 → supplier S2 citing PO-1 (an S1 order) | Conflicting reference | `unresolved`, no expected amount |
  | INV-6 → PO-4, as a **PDF** (optional) | Clean invoice in the other format | `reconciled` |
  | Correction case | Any invoice: the reviewer corrects one field | Record the status and amounts the recalculation should produce |

- Render images by running the **unchanged** `render_invoices.py` on a **copy** of the folder with the extended data. It needs Pillow, which is installed locally. Use both layouts. For a PDF, save one rendered image as PDF.
- `fixtures/expected-results.json`: one entry per invoice, linked to its file and the rule that decides it.
- Choose **five reference cases** covering: clean match, wrong price, duplicate, missing reference, correction. Check each by hand and note how.
- Write the generation method in the README (script, inputs, no random seed).
- Optionally run the `generate-assignment-data` skill (`.claude/skills/`) to help draft cases. Mark it `used` or `not-used` in the manifest, and still check every expected result by hand.

**Done when:** all fixtures are committed, expected results are hand-checked, and no app code reads `seed.json`'s invoice answers.

---

### Ticket 3: Reconciliation engine (no AI) — *full spec/plan/tasks*
**Goal:** all business rules as pure, tested TypeScript functions.

- Types: `ExtractedInvoice`, `PurchaseOrder`, `Receipt`, `Finding`, `ReconciliationResult`.
- `reconcile(invoice, references, alreadySeen)` → status, findings, expected/billed/difference in cents, the IDs of the PO and receipt used.
- Status order and finding codes exactly as in section 3.
- Rounding: all values are integer cents, so no rounding is needed. Parse "24.00" from documents to 2400 by string handling, not floating point. Document this rule.
- Summary function: counts per status, recoverable total, excluded total.
- Tests: one per seed case + each added case, using `fixtures/expected-results.json` as the answer key (not app output).

**Done when:** every fixture's expected result passes as a unit test, with no AI or database involved.

---

### Ticket 4: Storage, AI extraction and replay — *full spec/plan/tasks*
**Goal:** documents go in; saved, reconciled entries come out, live or replayed.

- SQLite tables (suggested): `documents` (id, file path, sha256, type), `extractions` (document, raw response, parsed fields, model, mode, created), `entries` (document, current fields, status, findings, review state), `corrections` (entry, field, old, new, note, time).
- Store uploaded files under `data/files/<sha256>.<ext>`.
- Extraction: send the image (`image` block) or PDF (`document` block) with a Zod schema via `messages.parse` + `zodOutputFormat`. Fields: invoice number, supplier ID, PO ID (nullable), SKU, quantity, unit price, total. Ask for `null` when a field is absent. **Never guess.**
- Errors → `failed` with a reason, and **the batch continues**: invalid output, API error, unreadable file. Add one clearly labelled **simulated failure** fixture.
- Live/replay switch as in section 4. Save every real response.
- Batch import endpoint and single upload endpoint.
- Compare 2 models on the seed invoices; record the choice and why.

**Done when:** importing the fixtures in **replay** mode produces the expected status for every invoice; data survives a restart; one simulated failure shows as `failed` without stopping the others.

---

### Ticket 5: Review queue UI
**Goal:** the table described in section 5.

- Status icons and 3–4 word tooltips (section 3 table).
- Status filter chips and header counts/totals.
- Expandable row: preview, extracted fields, matched records, step-by-step calculation, findings, source label (live/replayed/simulated).
- Import and upload buttons wired to ticket 4's endpoints.

**Done when:** the four seed invoices show the correct icon, tooltip and expanded details; filters and counts are correct.

---

### Ticket 6: Corrections and review history
**Goal:** a reviewer can fix a misread field and see the effect.

- Edit a field in the expanded row → rerun `reconcile` → save.
- Keep the original extraction; show the corrected values with a marker.
- History list: field, old → new, time, note, status before → after.
- "Mark reviewed" with a note.

**Done when:** the correction case from ticket 2 produces the hand-checked result, and the correction and history are still there after restarting the app.

---

### Ticket 7: Discrepancy notes and insights
**Goal:** the AI explains verified findings in plain words.

- For `discrepant` and `unresolved` entries, send the **findings and record IDs** (not the image) to the model and ask for a 2–4 sentence note that cites the invoice, PO and receipt. The note must not add facts that aren't in the findings, and must not call a discrepancy wrongdoing.
- Label the note "AI draft". Save and replay it like extractions.
- Insights panel: the most common finding type, and one process improvement supported by the results (for example, "invoices without a PO reference can't be matched; require PO numbers on invoices").

**Done when:** notes appear for flagged rows in replay mode and cite only real IDs.

---

### Ticket 8: Submission package
**Goal:** everything the brief asks for.

- `docs/results.md`: the five minimum-demonstration checks, with expected, observed, pass/fail and any unfixed failures.
- `README.md`: setup and run, **replay without an API key**, architecture, model and settings, data assumptions, rounding rule, ambiguities, limitations, **time spent**.
- LLM usage note: tools and models, which parts were generated, one representative instruction, and one correction (from `docs/ai-corrections.md`).
- `ai-workflow/README.md` + `manifest.json` completed: Claude Code version, model, plugins, project `CLAUDE.md`, `PLAN.md`, the feature templates, the `generate-assignment-data` skill, prompts, permission settings, the sprint-board workflow, sanitized copies of only the user-level settings that apply. Mark unused categories `not-used`.
- Presentation: a 3–5 minute recording, a few slides, or `docs/walkthrough.md`.
- Final check from a fresh clone: install, run in replay mode, run tests.

**Done when:** a stranger with no API key can clone, run, and see every check.

---

## 8. Minimum demonstration checks

These five must appear in `docs/results.md`.

1. **Clean invoice** (INV-1) matches PO-1 and RC-1; amounts agree with the hand calculation.
2. **Wrong price** (INV-2): expected 10,000, billed 12,000, difference **2,000 cents**, linked to the invoice and PO-2's agreed price.
3. **Duplicate** (second INV-1) is flagged and excluded from payable totals.
4. **Missing reference** (INV-3) stays unresolved, with no invented match or expected amount.
5. **Correction:** changing an extracted field reruns reconciliation, updates the saved result, and survives a restart.

---

## 9. Ambiguities to record in the README

Record each decision; don't invent policy.

1. **Billed quantity ≠ received quantity:** the rules say to compare but name no status. Proposed: `discrepant`, with a quantity finding, even when the amount difference is 0.
2. **Which copy is the duplicate:** the first one processed is treated as the original.
3. **Reprocessing the same file:** treated as reprocessing the existing entry, not a new invoice.
4. **Invoice total ≠ quantity × unit price:** not covered by the rules. Proposed: flag `TOTAL_ARITHMETIC`, and use quantity × unit price as the billed amount.
5. **Correcting a PO reference onto a missing-reference invoice:** allowed as a reviewer correction, recorded in history; the original extraction stays unresolved in the record.

---

## 10. Optional, only after everything else works

- OCR cross-check (Tesseract.js, Apache-2.0) that flags fields where it disagrees with the AI.
- Side-by-side comparison of the AI's original extraction and the reviewer's correction.
- CSV export of findings.
- Deployment. The brief calls cloud deployment unnecessary. SQLite doesn't persist on Vercel, and a public link can spend API credit.

## 11. Before the clock starts

- [ ] Model access agreed with the hiring team (with image support)
- [ ] Sprint board created
- [ ] First commit made (starter files + workflow files), unchanged originals included
- [ ] GitHub Actions on; `main` requires a PR and the `checks` status check (add the check after ticket 1's PR first runs CI)
- [ ] Workflow tried once on an unrelated practice repo
- [ ] Decide whether board setup counts toward the eight hours (assume yes unless told otherwise)
