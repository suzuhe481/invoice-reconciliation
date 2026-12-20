import { isFailure, reconcile } from "./reconcile";
import { STATUSES } from "./types";
import type { Extraction, ReconciliationResult, References, SeenInvoice, Status } from "./types";

export type BatchEntry = { file_id: string; extraction: Extraction };

/**
 * Reconcile invoices in processing order. Each readable invoice is remembered,
 * so a later copy with the same supplier + invoice number is the duplicate.
 * Failed extractions have no fields, so they can't be an original.
 */
export function reconcileBatch(
  entries: readonly BatchEntry[],
  references: References,
): ReconciliationResult[] {
  const seen: SeenInvoice[] = [];
  return entries.map(({ file_id, extraction }) => {
    const result = reconcile(file_id, extraction, references, seen);
    if (!isFailure(extraction) && result.status !== "duplicate") {
      seen.push({
        file_id,
        supplier_id: extraction.supplier_id,
        invoice_number: extraction.invoice_number,
      });
    }
    return result;
  });
}

export type Summary = {
  counts: Record<Status, number>;
  /** Sum of positive differences (overcharges) on discrepant invoices. */
  recoverable_cents: number;
  /** Billed amounts of duplicate and unresolved invoices, which are never totalled as recoverable. */
  excluded_cents: number;
  excluded_file_ids: string[];
};

export function summarize(results: readonly ReconciliationResult[]): Summary {
  const counts = Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<Status, number>;
  let recoverable_cents = 0;
  let excluded_cents = 0;
  const excluded_file_ids: string[] = [];

  for (const r of results) {
    counts[r.status] += 1;
    if (r.status === "discrepant" && (r.difference_cents ?? 0) > 0) {
      recoverable_cents += r.difference_cents!;
    }
    if (r.status === "duplicate" || r.status === "unresolved") {
      excluded_cents += r.billed_cents ?? 0;
      excluded_file_ids.push(r.file_id);
    }
  }
  return { counts, recoverable_cents, excluded_cents, excluded_file_ids };
}
