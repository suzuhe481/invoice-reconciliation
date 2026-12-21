import { parseCents } from "@/lib/reconcile/money";
import { isFailure } from "@/lib/reconcile/reconcile";
import type { ExtractedInvoice, Extraction } from "@/lib/reconcile/types";

// Reviewer corrections of extracted fields. Pure: no database, no AI.
// A corrected value goes through the same checks as an extracted one, so money
// is still parsed into integer cents by string handling (src/lib/reconcile/money.ts).

export const CORRECTABLE_FIELDS = [
  "invoice_number",
  "supplier_id",
  "po_id",
  "sku",
  "quantity",
  "unit_cents",
  "total_cents",
] as const satisfies readonly (keyof ExtractedInvoice)[];

export type CorrectableField = (typeof CORRECTABLE_FIELDS)[number];
export type FieldValue = ExtractedInvoice[CorrectableField];

export const isCorrectableField = (field: unknown): field is CorrectableField =>
  typeof field === "string" && (CORRECTABLE_FIELDS as readonly string[]).includes(field);

export type ParsedCorrection = { ok: true; value: FieldValue } | { ok: false; error: string };

/**
 * Turn the text a reviewer typed into the field's typed value.
 * Amounts: "25.00" -> 2500 (string handling only). Quantity: a whole number, 0 or more.
 * PO reference: blank means "no PO printed" (null). Other text fields: must not be blank.
 */
export function parseCorrection(field: CorrectableField, text: string): ParsedCorrection {
  const trimmed = text.trim();
  switch (field) {
    case "unit_cents":
    case "total_cents": {
      const cents = parseCents(trimmed);
      return cents === null
        ? { ok: false, error: `Not a valid amount: "${text}" (use e.g. 25.00)` }
        : { ok: true, value: cents };
    }
    case "quantity": {
      if (!/^\d+$/.test(trimmed)) return { ok: false, error: `Not a whole number of 0 or more: "${text}"` };
      const quantity = Number.parseInt(trimmed, 10);
      return Number.isSafeInteger(quantity)
        ? { ok: true, value: quantity }
        : { ok: false, error: `Quantity is too large: "${text}"` };
    }
    case "po_id":
      return { ok: true, value: trimmed === "" ? null : trimmed };
    case "invoice_number":
    case "supplier_id":
    case "sku":
      return trimmed === "" ? { ok: false, error: "Value must not be blank" } : { ok: true, value: trimmed };
  }
}

export type FieldCorrection = { field: string; new_value: FieldValue };

/**
 * Lay saved corrections over an extraction, oldest first so the latest value
 * of each field wins. Rows that aren't invoice fields (review events) are
 * skipped. A failed extraction has no fields to correct and stays failed.
 */
export function overlayCorrections(extraction: Extraction, corrections: readonly FieldCorrection[]): Extraction {
  if (isFailure(extraction)) return extraction;
  const out: ExtractedInvoice = { ...extraction };
  for (const c of corrections) {
    if (isCorrectableField(c.field)) (out as Record<CorrectableField, FieldValue>)[c.field] = c.new_value;
  }
  return out;
}

/** Fields whose current value differs from the original extraction. */
export function correctedFields(extracted: Extraction, current: Extraction): CorrectableField[] {
  if (isFailure(extracted) || isFailure(current)) return [];
  return CORRECTABLE_FIELDS.filter((f) => extracted[f] !== current[f]);
}
