import { describe, expect, it } from "vitest";
import {
  CORRECTABLE_FIELDS,
  correctedFields,
  overlayCorrections,
  parseCorrection,
} from "@/lib/corrections/fields";
import type { ExtractedInvoice } from "@/lib/reconcile";

// Pure checks of what a reviewer may type into a corrected field.

const invoice: ExtractedInvoice = {
  invoice_number: "INV-6",
  supplier_id: "S1",
  po_id: "PO-4",
  sku: "HUB-1",
  quantity: 3,
  unit_cents: 2580,
  total_cents: 7500,
};

describe("parseCorrection", () => {
  it("parses amounts into integer cents by string handling", () => {
    expect(parseCorrection("unit_cents", "25.00")).toEqual({ ok: true, value: 2500 });
    expect(parseCorrection("unit_cents", " $1,234.5 ")).toEqual({ ok: true, value: 123450 });
    expect(parseCorrection("total_cents", "75")).toEqual({ ok: true, value: 7500 });
  });

  it.each(["24.005", "-5", "abc", "", "12abc"])("rejects the amount %j", (text) => {
    expect(parseCorrection("unit_cents", text).ok).toBe(false);
    expect(parseCorrection("total_cents", text).ok).toBe(false);
  });

  it("takes a whole quantity of 0 or more", () => {
    expect(parseCorrection("quantity", "10")).toEqual({ ok: true, value: 10 });
    expect(parseCorrection("quantity", "0")).toEqual({ ok: true, value: 0 });
  });

  it.each(["-1", "1.5", "", "three", "99999999999999999999"])("rejects the quantity %j", (text) => {
    expect(parseCorrection("quantity", text).ok).toBe(false);
  });

  it("a blank PO reference means none printed", () => {
    expect(parseCorrection("po_id", "  ")).toEqual({ ok: true, value: null });
    expect(parseCorrection("po_id", " PO-1 ")).toEqual({ ok: true, value: "PO-1" });
  });

  it.each(["invoice_number", "supplier_id", "sku"] as const)("%s is trimmed and must not be blank", (field) => {
    expect(parseCorrection(field, " X-1 ")).toEqual({ ok: true, value: "X-1" });
    expect(parseCorrection(field, "   ").ok).toBe(false);
  });

  it("covers every extracted field", () => {
    expect([...CORRECTABLE_FIELDS].sort()).toEqual(Object.keys(invoice).sort());
  });
});

describe("overlayCorrections", () => {
  it("applies corrections in order, so the latest value of a field wins", () => {
    const out = overlayCorrections(invoice, [
      { field: "unit_cents", new_value: 2400 },
      { field: "review_state", new_value: "reviewed" },
      { field: "unit_cents", new_value: 2500 },
      { field: "po_id", new_value: null },
    ]);
    expect(out).toEqual({ ...invoice, unit_cents: 2500, po_id: null });
    expect(correctedFields(invoice, out)).toEqual(["po_id", "unit_cents"]);
  });

  it("leaves the input unchanged and a failed extraction failed", () => {
    overlayCorrections(invoice, [{ field: "unit_cents", new_value: 2500 }]);
    expect(invoice.unit_cents).toBe(2580);
    const failed = { failed: true as const, reason: "x" };
    expect(overlayCorrections(failed, [{ field: "unit_cents", new_value: 2500 }])).toBe(failed);
    expect(correctedFields(failed, invoice)).toEqual([]);
  });
});
