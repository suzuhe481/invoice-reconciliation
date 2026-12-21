import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { computeInsights } from "@/lib/insights";
import type { ReconciliationResult } from "@/lib/reconcile";

// Insights over the hand-checked answer key (not over app output).

const answers = JSON.parse(readFileSync("fixtures/expected-results.json", "utf8")) as {
  invoices: { invoice_number: string; status: ReconciliationResult["status"]; findings: { code: string }[] }[];
};

const asResult = (a: (typeof answers.invoices)[number]) =>
  ({ status: a.status, findings: a.findings }) as unknown as ReconciliationResult;

describe("computeInsights", () => {
  it("PO reference problems are the most common finding in the fixtures", () => {
    const insights = computeInsights(answers.invoices.map((a) => ({ result: asResult(a), name: a.invoice_number })));
    expect(insights.top).toMatchObject({ category: "po_reference", count: 2, invoices: ["INV-3", "INV-5"] });
    expect(insights.tied_with).toEqual([]);
    expect(insights.improvement).toBe(
      "Require a valid PO number from the supplier on every invoice: 2 invoices (INV-3, INV-5) couldn't be matched to a purchase order.",
    );
    expect(insights.categories.map((c) => [c.category, c.count])).toEqual([
      ["po_reference", 2],
      ["price", 1],
      ["quantity", 1],
      ["duplicate", 1],
    ]);
  });

  it("counts an invoice once per category and breaks ties in the fixed order", () => {
    const result = {
      status: "discrepant",
      findings: [{ code: "QTY_OVER_ORDERED" }, { code: "QTY_OVER_RECEIVED" }, { code: "TOTAL_ARITHMETIC" }],
    } as unknown as ReconciliationResult;
    const insights = computeInsights([{ result, name: "INV-9" }]);
    expect(insights.top).toMatchObject({ category: "quantity", count: 1 });
    expect(insights.tied_with).toEqual(["total"]);
  });

  it("has no top category or improvement when nothing was found", () => {
    const clean = { status: "reconciled", findings: [] } as unknown as ReconciliationResult;
    expect(computeInsights([{ result: clean, name: "INV-1" }])).toEqual({
      categories: [],
      top: null,
      tied_with: [],
      improvement: null,
    });
  });
});
