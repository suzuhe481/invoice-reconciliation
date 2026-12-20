import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  reconcile,
  reconcileBatch,
  summarize,
  type ExtractedInvoice,
  type ReconciliationResult,
  type References,
} from "@/lib/reconcile";

// The answer key is fixtures/expected-results.json, written and checked by
// hand. Inputs are fixtures/extracted-invoices.json, transcribed by hand from
// the documents. Nothing here reads seed.json's invoices or calls a model.

type ExpectedEntry = {
  file_id: string;
  invoice_number: string;
  status: string;
  matched_po?: string | null;
  matched_receipt?: string | null;
  expected_cents?: number | null;
  billed_cents?: number | null;
  difference_cents?: number | null;
  count_as_payable: boolean;
  duplicate_of?: string;
  findings: Record<string, unknown>[];
};
type Outcome = Pick<
  ReconciliationResult,
  "status" | "expected_cents" | "billed_cents" | "difference_cents"
> & { findings: Record<string, unknown>[] };

const readJson = <T>(path: string): T => JSON.parse(readFileSync(path, "utf8")) as T;

const references = readJson<References>("fixtures/reference-data.json");
const inputs = readJson<{ invoices: { file_id: string; extracted: ExtractedInvoice }[] }>(
  "fixtures/extracted-invoices.json",
);
const key = readJson<{
  processing_order: string[];
  invoices: ExpectedEntry[];
  corrections: {
    file_id: string;
    extracted_before: ExtractedInvoice;
    correction: { field: keyof ExtractedInvoice; old: number; new: number };
    before: Outcome;
    after: Outcome;
    history_entry: { status_before: string; status_after: string };
  }[];
  summary: {
    counts: Record<string, number>;
    recoverable_cents: number;
    excluded_from_totals: string[];
    excluded_cents: number;
  };
}>("fixtures/expected-results.json");

const entries = key.processing_order.map((file_id) => ({
  file_id,
  extraction: inputs.invoices.find((i) => i.file_id === file_id)!.extracted,
}));
const results = reconcileBatch(entries, references);
const resultFor = (file_id: string) => results.find((r) => r.file_id === file_id)!;

/** The fields the key states for this entry (absent keys are not asserted). */
const KEYED = [
  "status",
  "matched_po",
  "matched_receipt",
  "expected_cents",
  "billed_cents",
  "difference_cents",
  "count_as_payable",
  "duplicate_of",
] as const;

describe("answer key: every fixture invoice", () => {
  it.each(key.invoices)("$file_id ($invoice_number) -> $status", (entry) => {
    const result = resultFor(entry.file_id);
    for (const field of KEYED) {
      if (field in entry) expect(result[field], field).toEqual(entry[field]);
    }
    expect(result.findings).toHaveLength(entry.findings.length);
    expect(result.findings).toMatchObject(entry.findings);
  });

  it("matches the summary totals", () => {
    const summary = summarize(results);
    expect(summary.counts).toEqual(key.summary.counts);
    expect(summary.recoverable_cents).toBe(key.summary.recoverable_cents);
    expect(summary.excluded_cents).toBe(key.summary.excluded_cents);
    expect(summary.excluded_file_ids).toEqual(key.summary.excluded_from_totals);
  });
});

describe("answer key: correction case", () => {
  it.each(key.corrections)("$file_id: before and after the correction", (c) => {
    const pick = (r: ReconciliationResult): Outcome => ({
      status: r.status,
      expected_cents: r.expected_cents,
      billed_cents: r.billed_cents,
      difference_cents: r.difference_cents,
      findings: r.findings,
    });
    const before = reconcile(c.file_id, c.extracted_before, references, []);
    expect(pick(before)).toMatchObject(c.before);
    expect(before.findings).toHaveLength(c.before.findings.length);

    const corrected = { ...c.extracted_before, [c.correction.field]: c.correction.new };
    const after = reconcile(c.file_id, corrected, references, []);
    expect(pick(after)).toMatchObject(c.after);
    expect(after.findings).toHaveLength(c.after.findings.length);

    expect([before.status, after.status]).toEqual([
      c.history_entry.status_before,
      c.history_entry.status_after,
    ]);
  });
});

describe("minimum demonstration checks 1-4", () => {
  it("1. clean INV-1 matches PO-1 and RC-1 with no difference", () => {
    expect(resultFor("clean")).toMatchObject({
      status: "reconciled",
      matched_po: "PO-1",
      matched_receipt: "RC-1",
      expected_cents: 10000,
      billed_cents: 10000,
      difference_cents: 0,
      findings: [],
    });
  });

  it("2. wrong price INV-2: expected 10000, billed 12000, difference 2000 against PO-2's price", () => {
    expect(resultFor("wrong-price")).toMatchObject({
      status: "discrepant",
      matched_po: "PO-2",
      expected_cents: 10000,
      billed_cents: 12000,
      difference_cents: 2000,
      findings: [{ code: "PRICE_MISMATCH", billed_unit_cents: 2400, agreed_unit_cents: 2000 }],
    });
  });

  it("3. the second INV-1 is a duplicate and is excluded from payable totals", () => {
    const dup = resultFor("duplicate");
    expect(dup).toMatchObject({ status: "duplicate", duplicate_of: "clean", count_as_payable: false });
    expect(dup.expected_cents).toBeNull();
    const summary = summarize(results);
    expect(summary.excluded_file_ids).toContain("duplicate");
    expect(summary.recoverable_cents).toBe(2000);
  });

  it("4. INV-3 with no PO stays unresolved with no invented match or expected amount", () => {
    expect(resultFor("missing-reference")).toMatchObject({
      status: "unresolved",
      matched_po: null,
      matched_receipt: null,
      expected_cents: null,
      difference_cents: null,
      findings: [{ code: "PO_MISSING" }],
    });
  });
});

describe("edge cases (inline data)", () => {
  const refs: References = {
    purchase_orders: [
      { po_id: "P-A", supplier_id: "SA", sku: "X-1", quantity: 4, unit_cents: 1000 },
      { po_id: "P-B", supplier_id: "SA", sku: "X-1", quantity: 4, unit_cents: 1000 },
      { po_id: "P-C", supplier_id: "SA", sku: "X-1", quantity: 6, unit_cents: 1000 },
    ],
    receipts: [
      { receipt_id: "R-A", po_id: "P-A", sku: "X-1", quantity: 4 },
      // P-B has no receipt; P-C has two.
      { receipt_id: "R-C1", po_id: "P-C", sku: "X-1", quantity: 2 },
      { receipt_id: "R-C2", po_id: "P-C", sku: "X-1", quantity: 4 },
    ],
  };
  const inv = (over: Partial<ExtractedInvoice> = {}): ExtractedInvoice => ({
    invoice_number: "I-1",
    supplier_id: "SA",
    po_id: "P-A",
    sku: "X-1",
    quantity: 4,
    unit_cents: 1000,
    total_cents: 4000,
    ...over,
  });
  const codes = (r: ReconciliationResult) => r.findings.map((f) => f.code);

  it("reconciles a clean invoice", () => {
    expect(reconcile("f", inv(), refs, []).status).toBe("reconciled");
  });

  it("failed extraction -> failed, no amounts", () => {
    const r = reconcile("f", { failed: true, reason: "invalid output" }, refs, []);
    expect(r).toMatchObject({ status: "failed", billed_cents: null, count_as_payable: false });
    expect(codes(r)).toEqual(["EXTRACTION_FAILED"]);
  });

  it("duplicate wins over unresolved (status order)", () => {
    const seen = [{ file_id: "first", supplier_id: "SA", invoice_number: "I-1" }];
    const r = reconcile("second", inv({ po_id: null }), refs, seen);
    expect(r.status).toBe("duplicate");
    expect(r.duplicate_of).toBe("first");
  });

  it("same invoice number from another supplier is not a duplicate", () => {
    const seen = [{ file_id: "first", supplier_id: "SB", invoice_number: "I-1" }];
    expect(reconcile("f", inv(), refs, seen).status).toBe("reconciled");
  });

  it("empty PO text counts as missing", () => {
    expect(codes(reconcile("f", inv({ po_id: "  " }), refs, []))).toEqual(["PO_MISSING"]);
  });

  it("unknown PO -> unresolved with PO_UNKNOWN", () => {
    const r = reconcile("f", inv({ po_id: "P-Z" }), refs, []);
    expect(r).toMatchObject({ status: "unresolved", expected_cents: null, difference_cents: null });
    expect(r.findings).toMatchObject([{ code: "PO_UNKNOWN", po_id: "P-Z" }]);
  });

  it("SKU mismatch is listed first", () => {
    const r = reconcile("f", inv({ sku: "Y-9", unit_cents: 1100, total_cents: 4400 }), refs, []);
    expect(r.status).toBe("discrepant");
    expect(codes(r)).toEqual(["SKU_MISMATCH", "PRICE_MISMATCH"]);
  });

  it("under-billing: lower quantity gives under-ordered and under-received, negative difference", () => {
    const r = reconcile("f", inv({ quantity: 3, total_cents: 3000 }), refs, []);
    expect(codes(r)).toEqual(["QTY_UNDER_ORDERED", "QTY_UNDER_RECEIVED"]);
    expect(r.difference_cents).toBe(-1000);
    expect(summarize([r]).recoverable_cents).toBe(0);
  });

  it("over-ordered quantity", () => {
    const r = reconcile("f", inv({ quantity: 5, total_cents: 5000 }), refs, []);
    expect(codes(r)).toEqual(["QTY_OVER_ORDERED", "QTY_OVER_RECEIVED"]);
    expect(r.difference_cents).toBe(1000);
  });

  it("no receipt for the PO counts as 0 received (Ambiguity 4)", () => {
    const r = reconcile("f", inv({ po_id: "P-B" }), refs, []);
    expect(r.matched_receipt).toBeNull();
    expect(r.findings).toMatchObject([
      { code: "QTY_OVER_RECEIVED", billed_quantity: 4, received_quantity: 0 },
    ]);
  });

  it("several receipts for one PO are added up (Ambiguity 5)", () => {
    const r = reconcile("f", inv({ po_id: "P-C", quantity: 6, total_cents: 6000 }), refs, []);
    expect(r.status).toBe("reconciled");
    expect(r.matched_receipt).toBe("R-C1, R-C2");
  });

  it("does not match by amount: P-A and P-B are identical but the PO ID decides", () => {
    expect(reconcile("f", inv({ po_id: "P-B" }), refs, []).matched_po).toBe("P-B");
  });

  it("batch: a failed extraction never becomes the original", () => {
    const rs = reconcileBatch(
      [
        { file_id: "a", extraction: { failed: true, reason: "unreadable" } },
        { file_id: "b", extraction: inv() },
        { file_id: "c", extraction: inv() },
      ],
      refs,
    );
    expect(rs.map((r) => r.status)).toEqual(["failed", "reconciled", "duplicate"]);
    expect(rs[2].duplicate_of).toBe("b");
    expect(summarize(rs).counts).toEqual({
      failed: 1,
      duplicate: 1,
      unresolved: 0,
      discrepant: 0,
      reconciled: 1,
    });
  });
});
