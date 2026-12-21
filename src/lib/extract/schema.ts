import { z } from "zod";
import { parseCents } from "@/lib/reconcile/money";
import type { Extraction } from "@/lib/reconcile/types";

// What the model is asked to return. Every field is nullable so the model can
// say "not printed" instead of guessing. Amounts are the text as printed
// ("24.00"); code turns them into cents, so the model never does money maths.
export const InvoiceFields = z.object({
  invoice_number: z.string().nullable().describe("Invoice number exactly as printed, e.g. INV-1"),
  supplier_id: z.string().nullable().describe("Supplier ID exactly as printed, e.g. S1"),
  po_id: z
    .string()
    .nullable()
    .describe("Purchase order ID exactly as printed, e.g. PO-1; null if missing or not printed"),
  sku: z.string().nullable().describe("Item SKU exactly as printed"),
  quantity: z.number().int().nullable().describe("Billed quantity"),
  unit_price: z.string().nullable().describe("Unit price text as printed, without currency sign"),
  total: z.string().nullable().describe("Invoice total text as printed, without currency sign"),
});

export type InvoiceFields = z.infer<typeof InvoiceFields>;

const REQUIRED = ["invoice_number", "supplier_id", "sku", "quantity", "unit_price", "total"] as const;

const clean = (value: string | null): string | null => {
  const trimmed = value?.trim() ?? "";
  return trimmed === "" ? null : trimmed;
};

/**
 * Turn the model's fields into the engine's input. A missing PO stays null
 * (the engine reports it as unresolved). Any other missing field, or an amount
 * that isn't a plain two-decimal number, is a failed extraction: nothing is guessed.
 */
export function toExtraction(fields: InvoiceFields): Extraction {
  const missing = REQUIRED.filter((key) =>
    key === "quantity" ? fields.quantity === null : clean(fields[key]) === null,
  );
  if (missing.length > 0) {
    return { failed: true, reason: `Missing field: ${missing.join(", ")}` };
  }
  if (fields.quantity! < 0) {
    return { failed: true, reason: `Invalid quantity: ${fields.quantity}` };
  }
  const unit_cents = parseCents(fields.unit_price!);
  if (unit_cents === null) return { failed: true, reason: `Invalid unit price: "${fields.unit_price}"` };
  const total_cents = parseCents(fields.total!);
  if (total_cents === null) return { failed: true, reason: `Invalid total: "${fields.total}"` };

  return {
    invoice_number: clean(fields.invoice_number)!,
    supplier_id: clean(fields.supplier_id)!,
    po_id: clean(fields.po_id),
    sku: clean(fields.sku)!,
    quantity: fields.quantity!,
    unit_cents,
    total_cents,
  };
}
