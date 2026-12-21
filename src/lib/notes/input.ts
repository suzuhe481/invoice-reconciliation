import { createHash } from "node:crypto";
import { formatCents, isFailure } from "@/lib/reconcile";
import type { Extraction, Finding, ReconciliationResult } from "@/lib/reconcile";
import { NOTE_PROMPT_VERSION } from "./prompt";

// What the note model is given: the verified findings and record IDs, built by
// code from the engine's result. No image, no database IDs. Amounts come
// already formatted, so the model never does arithmetic.

/** Only these statuses get a note (issue #7). */
export const NOTE_STATUSES = ["discrepant", "unresolved"] as const;

export type NoteInput = {
  invoice_number: string;
  supplier_id: string;
  sku: string;
  /** The PO reference printed on the invoice (after any reviewer correction); null if none. */
  po_reference: string | null;
  status: (typeof NOTE_STATUSES)[number];
  matched_po: string | null;
  /** Receipt IDs for the matched PO; empty when none was recorded or no PO was matched. */
  matched_receipts: string[];
  expected: string | null;
  billed: string | null;
  difference: string | null;
  /** Unresolved invoices are never totalled as recoverable (domain.md rule 4). */
  counts_toward_recoverable_total: boolean;
  findings: Finding[];
};

const dollars = (cents: number | null): string | null =>
  cents === null ? null : `${cents < 0 ? "-" : ""}$${formatCents(Math.abs(cents))} (${cents} cents)`;

const signedDollars = (cents: number | null): string | null =>
  cents === null ? null : `${cents > 0 ? "+" : ""}${dollars(cents)}`;

/** The note input for a flagged entry, or null when the entry gets no note. */
export function noteInput(fields: Extraction, result: ReconciliationResult): NoteInput | null {
  if (isFailure(fields)) return null;
  if (result.status !== "discrepant" && result.status !== "unresolved") return null;
  return {
    invoice_number: fields.invoice_number,
    supplier_id: fields.supplier_id,
    sku: fields.sku,
    po_reference: fields.po_id,
    status: result.status,
    matched_po: result.matched_po,
    matched_receipts: result.matched_receipt ? result.matched_receipt.split(", ") : [],
    expected: dollars(result.expected_cents),
    billed: dollars(result.billed_cents),
    difference: signedDollars(result.difference_cents),
    counts_toward_recoverable_total: result.status === "discrepant" && (result.difference_cents ?? 0) > 0,
    findings: result.findings,
  };
}

/** Every record ID the note may cite: invoice, supplier, PO and receipt IDs in the input. */
export function allowedIds(input: NoteInput): Set<string> {
  const ids = new Set<string>([input.invoice_number, input.supplier_id, input.sku, ...input.matched_receipts]);
  for (const id of [input.po_reference, input.matched_po]) if (id) ids.add(id);
  for (const f of input.findings) {
    if ("po_id" in f) ids.add(f.po_id);
    if ("invoice_supplier_id" in f) ids.add(f.invoice_supplier_id);
    if ("po_supplier_id" in f) ids.add(f.po_supplier_id);
    if ("billed_sku" in f) ids.add(f.billed_sku);
    if ("ordered_sku" in f) ids.add(f.ordered_sku);
  }
  return ids;
}

/** Deterministic JSON: object keys sorted, so the same input always hashes the same. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

/** Replay key and "is this note current" key: the input plus the prompt version. */
export function inputHash(input: NoteInput): string {
  return createHash("sha256").update(`${NOTE_PROMPT_VERSION}\n${canonicalJson(input)}`).digest("hex");
}
