// Types for the reconciliation engine. All money is integer USD cents.
// Field names are snake_case to match the fixtures and the reference tables.

/** The fields read from one invoice document. */
export type ExtractedInvoice = {
  invoice_number: string;
  supplier_id: string;
  /** null when the document prints no purchase-order reference. */
  po_id: string | null;
  sku: string;
  quantity: number;
  unit_cents: number;
  /** The total printed on the invoice. */
  total_cents: number;
};

/** The extraction could not produce valid fields (unreadable file, AI unavailable, invalid output). */
export type ExtractionFailure = { failed: true; reason: string };

export type Extraction = ExtractedInvoice | ExtractionFailure;

export type PurchaseOrder = {
  po_id: string;
  supplier_id: string;
  sku: string;
  quantity: number;
  unit_cents: number;
};

export type Receipt = {
  receipt_id: string;
  po_id: string;
  sku: string;
  quantity: number;
};

export type References = {
  purchase_orders: PurchaseOrder[];
  receipts: Receipt[];
};

/** An invoice processed earlier, used for duplicate detection. */
export type SeenInvoice = {
  file_id: string;
  supplier_id: string;
  invoice_number: string;
};

/** In check order: the first that applies wins. */
export const STATUSES = ["failed", "duplicate", "unresolved", "discrepant", "reconciled"] as const;
export type Status = (typeof STATUSES)[number];

export type Finding =
  | { code: "EXTRACTION_FAILED"; label: string; reason: string }
  | {
      code: "DUPLICATE_OF";
      label: string;
      original_file_id: string;
      supplier_id: string;
      invoice_number: string;
    }
  | { code: "PO_MISSING"; label: string }
  | { code: "PO_UNKNOWN"; label: string; po_id: string }
  | {
      code: "PO_SUPPLIER_CONFLICT";
      label: string;
      invoice_supplier_id: string;
      po_id: string;
      po_supplier_id: string;
    }
  | { code: "SKU_MISMATCH"; label: string; billed_sku: string; ordered_sku: string }
  | { code: "PRICE_MISMATCH"; label: string; billed_unit_cents: number; agreed_unit_cents: number }
  | {
      code: "QTY_OVER_ORDERED" | "QTY_UNDER_ORDERED";
      label: string;
      billed_quantity: number;
      ordered_quantity: number;
    }
  | {
      code: "QTY_OVER_RECEIVED" | "QTY_UNDER_RECEIVED";
      label: string;
      billed_quantity: number;
      received_quantity: number;
    }
  | {
      code: "TOTAL_ARITHMETIC";
      label: string;
      invoice_total_cents: number;
      quantity_x_unit_cents: number;
    };

export type FindingCode = Finding["code"];

export type ReconciliationResult = {
  file_id: string;
  status: Status;
  /** Most important first; the first one is the tooltip. */
  findings: Finding[];
  matched_po: string | null;
  matched_receipt: string | null;
  /** Ordered quantity x agreed unit price. null unless a PO was matched. */
  expected_cents: number | null;
  /** Billed quantity x billed unit price. null only when extraction failed. */
  billed_cents: number | null;
  /** billed - expected; positive is an overcharge. null unless a PO was matched. */
  difference_cents: number | null;
  /** Only reconciled and discrepant invoices count toward totals. */
  count_as_payable: boolean;
  duplicate_of: string | null;
};
