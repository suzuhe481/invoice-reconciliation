import * as F from "./findings";
import type {
  Extraction,
  ExtractionFailure,
  Finding,
  ReconciliationResult,
  References,
  SeenInvoice,
} from "./types";

// Business rules from task/invoices/domain.md. Pure functions: no AI, no
// database, no I/O. Statuses are checked in order and the first that applies
// wins: failed -> duplicate -> unresolved -> discrepant -> reconciled.

export const isFailure = (extraction: Extraction): extraction is ExtractionFailure =>
  "failed" in extraction && extraction.failed === true;

const base = (file_id: string): Omit<ReconciliationResult, "status" | "findings"> => ({
  file_id,
  matched_po: null,
  matched_receipt: null,
  expected_cents: null,
  billed_cents: null,
  difference_cents: null,
  count_as_payable: false,
  duplicate_of: null,
});

/**
 * Reconcile one invoice against the reference tables.
 * `alreadySeen` lists invoices processed before this one; the first copy of a
 * supplier + invoice number is the original (README Ambiguity 2).
 */
export function reconcile(
  file_id: string,
  extraction: Extraction,
  references: References,
  alreadySeen: readonly SeenInvoice[],
): ReconciliationResult {
  // 1. failed
  if (isFailure(extraction)) {
    return { ...base(file_id), status: "failed", findings: [F.extractionFailed(extraction.reason)] };
  }

  const invoice = extraction;
  // Billed amount is quantity x unit price (README Ambiguity 3).
  const billed_cents = invoice.quantity * invoice.unit_cents;

  // 2. duplicate (domain.md rule 4): same supplier ID and invoice number.
  const original = alreadySeen.find(
    (seen) =>
      seen.supplier_id === invoice.supplier_id && seen.invoice_number === invoice.invoice_number,
  );
  if (original) {
    return {
      ...base(file_id),
      status: "duplicate",
      findings: [F.duplicateOf(original.file_id, invoice.supplier_id, invoice.invoice_number)],
      billed_cents,
      duplicate_of: original.file_id,
    };
  }

  // 3. unresolved (domain.md rule 2): match by supplier ID and PO ID only, never by amount.
  const unresolved = (finding: Finding): ReconciliationResult => ({
    ...base(file_id),
    status: "unresolved",
    findings: [finding],
    billed_cents,
  });
  const poId = invoice.po_id?.trim() ?? "";
  if (!poId) return unresolved(F.poMissing());
  const po = references.purchase_orders.find((p) => p.po_id === poId);
  if (!po) return unresolved(F.poUnknown(poId));
  if (po.supplier_id !== invoice.supplier_id) {
    return unresolved(F.poSupplierConflict(invoice.supplier_id, po));
  }

  // 4./5. matched: calculate and compare (domain.md rules 3-4).
  // No receipt counts as 0 received; several receipts are added up (README Ambiguities 4-5).
  const receipts = references.receipts.filter((r) => r.po_id === po.po_id);
  const received_quantity = receipts.reduce((sum, r) => sum + r.quantity, 0);
  const expected_cents = po.quantity * po.unit_cents;

  // Most important first; the first finding is the tooltip.
  const findings: Finding[] = [];
  if (invoice.sku !== po.sku) findings.push(F.skuMismatch(invoice.sku, po.sku));
  if (invoice.unit_cents !== po.unit_cents)
    findings.push(F.priceMismatch(invoice.unit_cents, po.unit_cents));
  if (invoice.quantity !== po.quantity)
    findings.push(F.orderedQuantity(invoice.quantity, po.quantity));
  if (invoice.quantity !== received_quantity)
    findings.push(F.receivedQuantity(invoice.quantity, received_quantity));
  if (invoice.total_cents !== billed_cents)
    findings.push(F.totalArithmetic(invoice.total_cents, billed_cents));

  return {
    ...base(file_id),
    status: findings.length > 0 ? "discrepant" : "reconciled",
    findings,
    matched_po: po.po_id,
    matched_receipt: receipts.length > 0 ? receipts.map((r) => r.receipt_id).join(", ") : null,
    expected_cents,
    billed_cents,
    difference_cents: billed_cents - expected_cents,
    count_as_payable: true,
  };
}
