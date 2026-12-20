// Reconciliation engine: pure business rules from task/invoices/domain.md.
// Must stay free of AI, database and file-system code.
export * from "./types";
export { parseCents, formatCents } from "./money";
export { reconcile, isFailure } from "./reconcile";
export { reconcileBatch, summarize } from "./summary";
export type { BatchEntry, Summary } from "./summary";
