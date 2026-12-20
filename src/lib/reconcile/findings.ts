import type { Finding, PurchaseOrder } from "./types";

// One builder per finding code. `label` is a short (3-4 word) tooltip text;
// the numbers behind each finding are kept so notes and the UI can cite them.

type Of<C extends Finding["code"]> = Extract<Finding, { code: C }>;

export const extractionFailed = (reason: string): Of<"EXTRACTION_FAILED"> => ({
  code: "EXTRACTION_FAILED",
  label: "Extraction failed – retry",
  reason,
});

export const duplicateOf = (
  original_file_id: string,
  supplier_id: string,
  invoice_number: string,
): Of<"DUPLICATE_OF"> => ({
  code: "DUPLICATE_OF",
  label: `Duplicate of ${invoice_number}`,
  original_file_id,
  supplier_id,
  invoice_number,
});

export const poMissing = (): Of<"PO_MISSING"> => ({
  code: "PO_MISSING",
  label: "Missing PO reference",
});

export const poUnknown = (po_id: string): Of<"PO_UNKNOWN"> => ({
  code: "PO_UNKNOWN",
  label: `Unknown PO ${po_id}`,
  po_id,
});

export const poSupplierConflict = (
  invoice_supplier_id: string,
  po: PurchaseOrder,
): Of<"PO_SUPPLIER_CONFLICT"> => ({
  code: "PO_SUPPLIER_CONFLICT",
  label: "PO belongs to another supplier",
  invoice_supplier_id,
  po_id: po.po_id,
  po_supplier_id: po.supplier_id,
});

export const skuMismatch = (billed_sku: string, ordered_sku: string): Of<"SKU_MISMATCH"> => ({
  code: "SKU_MISMATCH",
  label: "Item differs from PO",
  billed_sku,
  ordered_sku,
});

export const priceMismatch = (
  billed_unit_cents: number,
  agreed_unit_cents: number,
): Of<"PRICE_MISMATCH"> => ({
  code: "PRICE_MISMATCH",
  label: billed_unit_cents > agreed_unit_cents ? "Unit price too high" : "Unit price too low",
  billed_unit_cents,
  agreed_unit_cents,
});

export const orderedQuantity = (
  billed_quantity: number,
  ordered_quantity: number,
): Of<"QTY_OVER_ORDERED" | "QTY_UNDER_ORDERED"> =>
  billed_quantity > ordered_quantity
    ? { code: "QTY_OVER_ORDERED", label: "Billed more than ordered", billed_quantity, ordered_quantity }
    : { code: "QTY_UNDER_ORDERED", label: "Billed less than ordered", billed_quantity, ordered_quantity };

export const receivedQuantity = (
  billed_quantity: number,
  received_quantity: number,
): Of<"QTY_OVER_RECEIVED" | "QTY_UNDER_RECEIVED"> =>
  billed_quantity > received_quantity
    ? { code: "QTY_OVER_RECEIVED", label: "Billed more than received", billed_quantity, received_quantity }
    : { code: "QTY_UNDER_RECEIVED", label: "Billed less than received", billed_quantity, received_quantity };

export const totalArithmetic = (
  invoice_total_cents: number,
  quantity_x_unit_cents: number,
): Of<"TOTAL_ARITHMETIC"> => ({
  code: "TOTAL_ARITHMETIC",
  label: "Invoice total doesn't add up",
  invoice_total_cents,
  quantity_x_unit_cents,
});
