# <Feature Name> — Tasks

<!-- Each slice is one reviewable chunk (~200–400 lines). Tick boxes as you go. Run the verification gates (npm run typecheck, npm run lint, npm test) at the end of every slice. Drop a slice that doesn't apply, and add one if needed. -->

## Slice 1: Data & Types

- [ ] Add / update types and Zod schemas in `src/lib/`
- [ ] Add or update SQLite tables and fixtures, if needed
- [ ] Vitest coverage for the data layer

## Slice 2: Logic / AI Integration

- [ ] Implement the business logic or model call
- [ ] Handle failures visibly (invalid output, API error, missing reference) without stopping the batch
- [ ] Save real model responses for replay, if this slice calls a model
- [ ] Vitest coverage against `fixtures/expected-results.json`

## Slice 3: UI & Wiring

- [ ] Add route handlers and wire them to the UI
- [ ] Loading, empty, error and failed states
- [ ] Manual check in the running app
- [ ] Update `ai-workflow/` and the README for anything this feature changed
- [ ] All verification gates pass
