import type { FindingCode, ReconciliationResult } from "@/lib/reconcile";

// Queue insights (issue #7), computed in code from the engine's findings. No
// AI: the categories and improvement texts are fixed here, and each
// improvement is shown only with the counts and invoices that support it.

export type InsightCategory =
  | "po_reference"
  | "price"
  | "quantity"
  | "item"
  | "total"
  | "duplicate"
  | "extraction";

/** Fixed order: also the tie-break when two categories have the same count. */
export const CATEGORY_ORDER: InsightCategory[] = [
  "po_reference",
  "price",
  "quantity",
  "item",
  "total",
  "duplicate",
  "extraction",
];

export const CATEGORY_OF: Record<FindingCode, InsightCategory> = {
  PO_MISSING: "po_reference",
  PO_UNKNOWN: "po_reference",
  PO_SUPPLIER_CONFLICT: "po_reference",
  PRICE_MISMATCH: "price",
  QTY_OVER_ORDERED: "quantity",
  QTY_UNDER_ORDERED: "quantity",
  QTY_OVER_RECEIVED: "quantity",
  QTY_UNDER_RECEIVED: "quantity",
  SKU_MISMATCH: "item",
  TOTAL_ARITHMETIC: "total",
  DUPLICATE_OF: "duplicate",
  EXTRACTION_FAILED: "extraction",
};

export const CATEGORY_LABELS: Record<InsightCategory, string> = {
  po_reference: "PO reference problems",
  price: "Unit price differs from PO",
  quantity: "Quantity differs from PO or receipt",
  item: "Item differs from PO",
  total: "Invoice total doesn't add up",
  duplicate: "Duplicate submissions",
  extraction: "Extraction failures",
};

const plural = (n: number) => (n === 1 ? "invoice" : "invoices");

/** One process improvement per category, with the evidence filled in. */
const IMPROVEMENTS: Record<InsightCategory, (n: number, list: string) => string> = {
  po_reference: (n, list) =>
    `Require a valid PO number from the supplier on every invoice: ${n} ${plural(n)} (${list}) couldn't be matched to a purchase order.`,
  price: (n, list) =>
    `Send suppliers the agreed PO unit price with each order: ${n} ${plural(n)} (${list}) billed a different unit price.`,
  quantity: (n, list) =>
    `Bill only for quantities ordered and received: ${n} ${plural(n)} (${list}) billed a quantity that differs from the PO or receipt.`,
  item: (n, list) =>
    `Ask suppliers to bill the SKU on the PO: ${n} ${plural(n)} (${list}) billed a different item.`,
  total: (n, list) =>
    `Check that invoice totals equal quantity × unit price at intake: ${n} ${plural(n)} (${list}) didn't add up.`,
  duplicate: (n, list) =>
    `Check supplier + invoice number at intake before review: ${n} ${plural(n)} (${list}) had already been submitted.`,
  extraction: (n, list) =>
    `Ask suppliers for clear PNG, JPEG or PDF invoices: ${n} ${plural(n)} (${list}) couldn't be read.`,
};

export type CategoryCount = { category: InsightCategory; label: string; count: number; invoices: string[] };

export type Insights = {
  /** Categories with at least one invoice, most common first (ties in CATEGORY_ORDER). */
  categories: CategoryCount[];
  top: CategoryCount | null;
  /** Other categories with the same count as the top one. */
  tied_with: InsightCategory[];
  improvement: string | null;
};

/** An invoice's display name: its invoice number, else the file name. */
export type InsightEntry = { result: ReconciliationResult; name: string };

export function computeInsights(entries: readonly InsightEntry[]): Insights {
  const byCategory = new Map<InsightCategory, string[]>();
  for (const { result, name } of entries) {
    // Each invoice counts once per category, however many findings it has in it.
    const categories = new Set(result.findings.map((f) => CATEGORY_OF[f.code]));
    for (const c of categories) byCategory.set(c, [...(byCategory.get(c) ?? []), name]);
  }
  const categories = CATEGORY_ORDER.filter((c) => byCategory.has(c))
    .map((c) => ({ category: c, label: CATEGORY_LABELS[c], count: byCategory.get(c)!.length, invoices: byCategory.get(c)! }))
    .sort((a, b) => b.count - a.count || CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category));
  const top = categories[0] ?? null;
  return {
    categories,
    top,
    tied_with: top ? categories.slice(1).filter((c) => c.count === top.count).map((c) => c.category) : [],
    improvement: top ? IMPROVEMENTS[top.category](top.count, top.invoices.join(", ")) : null,
  };
}
