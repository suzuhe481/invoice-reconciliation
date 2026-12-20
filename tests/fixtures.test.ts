import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Integrity checks on the hand-written fixtures. These check the answer key
// against the reference data and the invoice source data. They are not
// reconciliation logic and never read the app's output.

type PurchaseOrder = {
  po_id: string;
  supplier_id: string;
  sku: string;
  quantity: number;
  unit_cents: number;
};
type Receipt = { receipt_id: string; po_id: string; sku: string; quantity: number };
type SourceInvoice = {
  file_id: string;
  invoice_number: string;
  supplier_id: string;
  po_id: string | null;
  sku: string;
  quantity: number;
  unit_cents: number;
  total_cents: number;
  layout: "a" | "b";
};
type ExpectedEntry = {
  file_id: string;
  file: string;
  invoice_number: string;
  status: string;
  matched_po?: string | null;
  matched_receipt?: string | null;
  expected_cents?: number | null;
  billed_cents?: number | null;
  difference_cents?: number | null;
  count_as_payable: boolean;
};
type Correction = {
  file_id: string;
  extracted_before: Omit<SourceInvoice, "file_id" | "layout">;
  correction: { field: keyof SourceInvoice; old: number; new: number };
  before: { expected_cents: number; billed_cents: number; difference_cents: number };
  after: { expected_cents: number; billed_cents: number; difference_cents: number };
};

const readJson = <T>(path: string): T => JSON.parse(readFileSync(path, "utf8")) as T;

const reference = readJson<{ purchase_orders: PurchaseOrder[]; receipts: Receipt[] }>(
  "fixtures/reference-data.json",
);
const source = readJson<{ invoices: SourceInvoice[] }>("fixtures/invoices-source.json");
const expected = readJson<{
  processing_order: string[];
  invoices: ExpectedEntry[];
  corrections: Correction[];
  summary: {
    counts: Record<string, number>;
    recoverable_cents: number;
    excluded_from_totals: string[];
    excluded_cents: number;
  };
  reference_cases: { file_id: string }[];
}>("fixtures/expected-results.json");

const extracted = readJson<{
  invoices: { file_id: string; file: string; extracted: Omit<SourceInvoice, "file_id" | "layout"> }[];
}>("fixtures/extracted-invoices.json");

const poById = new Map(reference.purchase_orders.map((po) => [po.po_id, po]));
const receiptByPo = new Map(reference.receipts.map((rc) => [rc.po_id, rc]));

describe("fixtures/reference-data.json", () => {
  it("keeps the seed purchase orders and receipts unchanged", () => {
    // Reads only the reference tables from seed.json, never its invoice answers.
    const { purchase_orders, receipts } = readJson<{
      purchase_orders: PurchaseOrder[];
      receipts: Receipt[];
    }>("task/invoices/seed.json");
    expect(reference.purchase_orders.slice(0, purchase_orders.length)).toEqual(purchase_orders);
    expect(reference.receipts.slice(0, receipts.length)).toEqual(receipts);
  });

  it("has unique IDs and every receipt points at a PO with the same SKU", () => {
    expect(poById.size).toBe(reference.purchase_orders.length);
    expect(new Set(reference.receipts.map((rc) => rc.receipt_id)).size).toBe(
      reference.receipts.length,
    );
    for (const rc of reference.receipts) {
      expect(poById.get(rc.po_id)?.sku).toBe(rc.sku);
    }
  });
});

describe("fixtures/invoices-source.json", () => {
  it.each(source.invoices)("$invoice_number total equals quantity x unit price", (inv) => {
    expect(inv.quantity * inv.unit_cents).toBe(inv.total_cents);
  });

  it("uses both supplied layouts", () => {
    expect(new Set(source.invoices.map((inv) => inv.layout))).toEqual(new Set(["a", "b"]));
  });
});

describe("fixtures/expected-results.json", () => {
  it("has exactly one entry per invoice file, and every file exists", () => {
    const ids = expected.invoices.map((e) => e.file_id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(expected.processing_order);
    for (const entry of expected.invoices) {
      expect(existsSync(entry.file), entry.file).toBe(true);
    }
    for (const inv of source.invoices) {
      expect(ids).toContain(inv.file_id);
    }
  });

  it("keeps every value from the seed expected results", () => {
    const seedExpected = readJson<Record<string, unknown>[]>(
      "task/invoices/expected-seed-results.json",
    );
    for (const seed of seedExpected) {
      const entry = expected.invoices.find((e) => e.file_id === seed.file_id);
      expect(entry).toMatchObject(seed);
    }
  });

  it("agrees with the source data for every added invoice", () => {
    for (const inv of source.invoices) {
      const entry = expected.invoices.find((e) => e.file_id === inv.file_id)!;
      expect(entry.invoice_number).toBe(inv.invoice_number);
      expect(entry.billed_cents).toBe(inv.total_cents);
    }
  });

  it("matched entries: supplier + PO agree, expected = PO qty x unit, difference = billed - expected", () => {
    for (const entry of expected.invoices.filter((e) => e.matched_po)) {
      const po = poById.get(entry.matched_po!)!;
      expect(po, entry.file_id).toBeDefined();
      expect(entry.matched_receipt).toBe(receiptByPo.get(po.po_id)?.receipt_id);
      const inv = source.invoices.find((i) => i.file_id === entry.file_id);
      if (inv) expect(inv.supplier_id).toBe(po.supplier_id);
      expect(entry.expected_cents).toBe(po.quantity * po.unit_cents);
      expect(entry.difference_cents).toBe(entry.billed_cents! - entry.expected_cents!);
    }
  });

  it("unresolved and duplicate entries have no expected amount and are not payable", () => {
    for (const entry of expected.invoices.filter((e) =>
      ["unresolved", "duplicate"].includes(e.status),
    )) {
      expect(entry.expected_cents ?? null).toBeNull();
      expect(entry.difference_cents ?? null).toBeNull();
      expect(entry.count_as_payable).toBe(false);
    }
  });

  it("summary counts and recoverable total agree with the entries", () => {
    const counts: Record<string, number> = {
      reconciled: 0,
      discrepant: 0,
      unresolved: 0,
      duplicate: 0,
      failed: 0,
    };
    for (const entry of expected.invoices) counts[entry.status] += 1;
    expect(expected.summary.counts).toEqual(counts);
    const recoverable = expected.invoices
      .filter((e) => e.status === "discrepant" && (e.difference_cents ?? 0) > 0)
      .reduce((sum, e) => sum + e.difference_cents!, 0);
    expect(expected.summary.recoverable_cents).toBe(recoverable);
  });

  it("excluded total equals the billed totals of the excluded entries", () => {
    const excluded = expected.invoices.filter((e) =>
      expected.summary.excluded_from_totals.includes(e.file_id),
    );
    expect(excluded.map((e) => e.file_id)).toEqual(expected.summary.excluded_from_totals);
    const total = excluded.reduce((sum, e) => sum + e.billed_cents!, 0);
    expect(expected.summary.excluded_cents).toBe(total);
  });

  it("lists five reference cases that point at real entries", () => {
    expect(expected.reference_cases).toHaveLength(5);
    for (const rc of expected.reference_cases) {
      expect(expected.processing_order).toContain(rc.file_id);
    }
  });

  it.each(expected.corrections)("correction on $file_id has consistent arithmetic", (c) => {
    const inv = source.invoices.find((i) => i.file_id === c.file_id)!;
    const po = poById.get(inv.po_id!)!;
    const field = c.correction.field;
    expect(c.extracted_before[field as keyof Correction["extracted_before"]]).toBe(
      c.correction.old,
    );
    expect(inv[field]).toBe(c.correction.new);

    const agreed = po.quantity * po.unit_cents;
    const before = c.extracted_before.quantity * c.extracted_before.unit_cents;
    expect(c.before).toMatchObject({
      expected_cents: agreed,
      billed_cents: before,
      difference_cents: before - agreed,
    });
    const after = inv.quantity * inv.unit_cents;
    expect(c.after).toMatchObject({
      expected_cents: agreed,
      billed_cents: after,
      difference_cents: after - agreed,
    });
  });
});

describe("fixtures/extracted-invoices.json", () => {
  it("has one extraction per answer-key entry, for the same file", () => {
    expect(extracted.invoices.map((e) => e.file_id)).toEqual(expected.processing_order);
    for (const e of extracted.invoices) {
      const entry = expected.invoices.find((x) => x.file_id === e.file_id)!;
      expect(e.file).toBe(entry.file);
      expect(e.extracted.invoice_number).toBe(entry.invoice_number);
    }
  });

  it.each(extracted.invoices)("$file_id total equals quantity x unit price", ({ extracted: x }) => {
    expect(x.quantity * x.unit_cents).toBe(x.total_cents);
  });

  it("agrees with the render data for every added invoice", () => {
    for (const { file_id, layout, ...fields } of source.invoices) {
      void layout;
      const e = extracted.invoices.find((x) => x.file_id === file_id)!;
      expect(e.extracted).toEqual(fields);
    }
  });
});
