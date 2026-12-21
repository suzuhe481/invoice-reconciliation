import { formatCents, isFailure } from "@/lib/reconcile";
import type { PurchaseOrder, Receipt, ReconciliationResult, References, Status } from "@/lib/reconcile";
import type { EntryView } from "@/lib/ingest";
import type { ExtractionSource } from "@/lib/extract";

// Display helpers for the review queue. They only format what the engine in
// src/lib/reconcile produced; no status, amount or match is decided here.

export type StatusMeta = {
  icon: string;
  label: string;
  /** Tailwind classes for the icon badge. */
  tone: string;
};

/** PLAN.md section 3: red = act on, amber = needs information, grey = not counted, green = fine. */
export const STATUS_META: Record<Status, StatusMeta> = {
  failed: { icon: "⚠", label: "Failed", tone: "bg-zinc-200 text-zinc-700 dark:bg-zinc-700 dark:text-zinc-200" },
  duplicate: {
    icon: "⧉",
    label: "Duplicate",
    tone: "bg-zinc-200 text-zinc-700 dark:bg-zinc-700 dark:text-zinc-200",
  },
  unresolved: {
    icon: "?",
    label: "Unresolved",
    tone: "bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200",
  },
  discrepant: { icon: "✕", label: "Discrepant", tone: "bg-red-100 text-red-700 dark:bg-red-900/60 dark:text-red-200" },
  reconciled: {
    icon: "✓",
    label: "Reconciled",
    tone: "bg-green-100 text-green-700 dark:bg-green-900/60 dark:text-green-200",
  },
};

/** The engine orders findings most important first, so the first one is the tooltip. */
export function tooltipFor(result: ReconciliationResult): string {
  return result.findings[0]?.label ?? "Matches PO and receipt";
}

export function sourceLabel(source: ExtractionSource): string {
  return source ?? "not sent to model";
}

/** 2400 -> "$24.00". */
export const money = (cents: number): string =>
  cents < 0 ? `-$${formatCents(-cents)}` : `$${formatCents(cents)}`;

/** 2000 -> "+$20.00", -240 -> "-$2.40", 0 -> "$0.00". */
export const signedMoney = (cents: number): string => (cents > 0 ? `+${money(cents)}` : money(cents));

/** "–" for a missing amount (unresolved or failed rows). */
export const moneyOrDash = (cents: number | null, signed = false): string =>
  cents === null ? "–" : signed ? signedMoney(cents) : money(cents);

export type MatchedRecords = { po: PurchaseOrder | null; receipts: Receipt[] };

/** The reference rows behind the engine's matched_po and matched_receipt IDs. */
export function matchedRecords(result: ReconciliationResult, references: References): MatchedRecords {
  const po = result.matched_po
    ? (references.purchase_orders.find((p) => p.po_id === result.matched_po) ?? null)
    : null;
  const ids = result.matched_receipt ? result.matched_receipt.split(", ") : [];
  const receipts = references.receipts.filter((r) => ids.includes(r.receipt_id));
  return { po, receipts };
}

/**
 * The calculation shown step by step. Amounts come from the engine's result;
 * the quantities and prices are the inputs it used, shown for the reader.
 */
export function calculationSteps(entry: EntryView, references: References): string[] {
  const { result, fields } = entry;
  if (isFailure(fields)) return [];
  const billed = result.billed_cents;
  const billedLine =
    billed === null
      ? null
      : `Billed = ${fields.quantity} billed × ${money(fields.unit_cents)} billed price = ${money(billed)} (${billed}¢)`;
  const { po } = matchedRecords(result, references);
  if (!po || result.expected_cents === null || result.difference_cents === null) {
    return [
      ...(billedLine ? [billedLine] : []),
      "Expected: not calculated, because no purchase order was matched",
    ];
  }
  const diff = result.difference_cents;
  const meaning = diff > 0 ? "overcharge" : diff < 0 ? "undercharge" : "no difference";
  return [
    `Expected = ${po.quantity} ordered × ${money(po.unit_cents)} agreed price = ${money(result.expected_cents)} (${result.expected_cents}¢)`,
    ...(billedLine ? [billedLine] : []),
    `Difference = billed − expected = ${signedMoney(diff)} (${diff > 0 ? "+" : ""}${diff}¢, ${meaning})`,
  ];
}

export type Filter = "all" | Status;

export const FILTERS: Filter[] = ["all", "reconciled", "discrepant", "unresolved", "duplicate", "failed"];

export function filterEntries<T extends { status: Status }>(entries: readonly T[], filter: Filter): T[] {
  return filter === "all" ? [...entries] : entries.filter((e) => e.status === filter);
}

// Corrections (ticket 6): labels and formatting for extracted fields and history.

export const FIELD_LABELS: Record<string, string> = {
  invoice_number: "Invoice number",
  supplier_id: "Supplier",
  po_id: "PO reference",
  sku: "SKU",
  quantity: "Quantity",
  unit_cents: "Unit price",
  total_cents: "Printed total",
  review_state: "Review",
};

const isMoneyField = (field: string) => field === "unit_cents" || field === "total_cents";

/** A field value for display: money as "$25.00 (2500¢)", a missing PO as "none printed". */
export function formatFieldValue(field: string, value: unknown): string {
  if (value === null || value === undefined) return field === "po_id" ? "none printed" : "–";
  if (isMoneyField(field) && typeof value === "number") return `${money(value)} (${value}¢)`;
  return String(value);
}

/** The text an edit box starts with: money as "25.00", a missing PO as blank. */
export function editText(field: string, value: unknown): string {
  if (value === null || value === undefined) return "";
  if (isMoneyField(field) && typeof value === "number") return formatCents(value);
  return String(value);
}
