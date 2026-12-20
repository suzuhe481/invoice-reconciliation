# <Feature Name>

- **Issue:** #<issue-number>
- **Branch:** `hector/<issue-number>-<short-slug>`
- **Status:** Draft <!-- Draft → Approved. Only the user approves. Don't write code while this says Draft. -->

## Goal

<!-- What problem this solves and for whom, in 2–4 sentences. What does "done" look like? Link the PLAN.md ticket and any minimum-demonstration check it covers. -->

## Domain Rules Applied

<!-- Which rules from task/invoices/domain.md this feature implements, quoted by number. Don't add rules that aren't written there. -->

-

## User Flow

<!-- Numbered steps from the reviewer's point of view: where they start, what they click, what they see. Write "None" for back-end-only features. -->

1.

## Data & AI Contract

<!-- Everything this feature depends on or produces:
     - Types in src/lib/ (new or changed)
     - SQLite tables and columns
     - API routes (method, path, request body, response shape)
     - Zod schemas
     - Model calls: model ID, what is sent (image / PDF / findings), the expected output schema, and the prompt file
     Write "None" for any part that doesn't apply. -->

## Edge Cases & Ambiguities

<!-- Missing or conflicting references, invalid AI output, API failure, duplicates, corrections. For each one, say what the app does. Ambiguities in the rules also go in the README's "Ambiguities" section. -->

| Case | Behaviour |
| ---- | --------- |
|      |           |

## UI Sections & States

<!-- Each visible section or component and what it shows in each state. Write "None" if the feature has no UI. -->

| Section | Loading | Empty | Error | Failed (AI) |
| ------- | ------- | ----- | ----- | ----------- |
|         |         |       |       |             |

## Out of Scope

<!-- What this feature deliberately does NOT do, so the work doesn't grow. -->

-
