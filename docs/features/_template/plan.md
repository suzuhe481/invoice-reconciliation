# <Feature Name> — Implementation Plan

<!-- How spec.md will be built. Read PLAN.md (sections 3–5) and CLAUDE.md first. -->

## Files to Create / Modify

<!-- One line per file, with the reason. Reuse existing utilities and components; name them here. Never list files in task/. -->

| File | Create / Modify | Purpose |
| ---- | --------------- | ------- |
|      |                 |         |

## Server vs. Client Boundaries

<!-- What runs on the server (route handlers in src/app/api/, src/lib/) and what runs in the browser ("use client" components). The API key and all model calls stay server-side. Reconciliation logic in src/lib/reconcile/ stays free of AI and database code. -->

## Persistence

<!-- What is saved and where: SQLite tables in data/app.db, stored files in data/files/. What must survive a restart, and how npm run reset clears it. Write "None" if nothing is saved. -->

## Live / Replay Behaviour

<!-- For any model call: what is saved to fixtures/model-responses/ (raw response, model ID, prompt version, timestamp), how replay mode finds it, and how live, replayed and simulated-failure results are labelled. Write "None" if the feature makes no model calls. -->

## Test Strategy

- **Vitest (`tests/`):** <!-- behaviours to cover, checked against fixtures/expected-results.json, never against app output -->
- **Manual check:** <!-- the steps the user follows in the running app, or "None" with a reason -->
