import { describe, expect, it } from "vitest";
import { InvoiceFields, toExtraction } from "@/lib/extract/schema";

const fields = (over: Partial<InvoiceFields> = {}): InvoiceFields => ({
  invoice_number: "INV-2",
  supplier_id: "S1",
  po_id: "PO-2",
  sku: "CAB-1",
  quantity: 5,
  unit_price: "24.00",
  total: "120.00",
  ...over,
});

describe("toExtraction", () => {
  it("converts printed amounts to integer cents by string handling", () => {
    expect(toExtraction(fields())).toEqual({
      invoice_number: "INV-2",
      supplier_id: "S1",
      po_id: "PO-2",
      sku: "CAB-1",
      quantity: 5,
      unit_cents: 2400,
      total_cents: 12000,
    });
  });

  it("keeps a missing PO as null instead of failing (engine reports unresolved)", () => {
    expect(toExtraction(fields({ po_id: null }))).toMatchObject({ po_id: null });
    expect(toExtraction(fields({ po_id: "  " }))).toMatchObject({ po_id: null });
  });

  it("trims whitespace around text fields", () => {
    expect(toExtraction(fields({ invoice_number: " INV-2 " }))).toMatchObject({
      invoice_number: "INV-2",
    });
  });

  it.each(["invoice_number", "supplier_id", "sku", "quantity", "unit_price", "total"] as const)(
    "fails when %s is missing, never guessing",
    (key) => {
      expect(toExtraction(fields({ [key]: null }))).toEqual({
        failed: true,
        reason: `Missing field: ${key}`,
      });
    },
  );

  it("fails on an amount that is not a plain two-decimal number", () => {
    expect(toExtraction(fields({ unit_price: "24.005" }))).toEqual({
      failed: true,
      reason: 'Invalid unit price: "24.005"',
    });
    expect(toExtraction(fields({ total: "about 120" }))).toMatchObject({ failed: true });
  });

  it("fails on a negative quantity", () => {
    expect(toExtraction(fields({ quantity: -1 }))).toMatchObject({ failed: true });
  });

  it("the Zod schema rejects a non-integer quantity", () => {
    expect(InvoiceFields.safeParse(fields({ quantity: 2.5 })).success).toBe(false);
  });
});
