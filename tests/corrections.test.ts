import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { POST as postCorrection } from "@/app/api/entries/[id]/corrections/route";
import { POST as postReview } from "@/app/api/entries/[id]/review/route";
import { correctField, markReviewed } from "@/lib/corrections";
import { closeDb } from "@/lib/db";
import { getEntry, importFixtures, listEntries, type EntryView } from "@/lib/ingest";
import type { ExtractedInvoice } from "@/lib/reconcile";

// Demo check 5: a reviewer corrects a misread field, reconciliation reruns,
// the result is saved, and correction and history survive a restart.
// Checked against the hand-written answer key (fixtures/expected-results.json).

type Answers = {
  corrections: {
    file_id: string;
    extracted_before: ExtractedInvoice;
    correction: { field: "unit_cents"; old: number; new: number };
    before: Record<string, unknown> & { findings: Record<string, unknown>[] };
    after: Record<string, unknown> & { findings: Record<string, unknown>[] };
    history_entry: Record<string, unknown>;
  }[];
  invoices: { file_id: string; file: string }[];
  summary: { counts: Record<string, number>; recoverable_cents: number; excluded_cents: number };
};
const answers = JSON.parse(readFileSync("fixtures/expected-results.json", "utf8")) as Answers;
const CASE = answers.corrections[0];
const CASE_FILE = answers.invoices.find((i) => i.file_id === CASE.file_id)!.file;

// Simulate the misread from the answer key: the replayed extraction of the
// INV-6 PDF comes back with unit price 25.80 instead of the printed 25.00.
vi.mock("@/lib/extract", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/extract")>();
  return {
    ...actual,
    extractDocument: async (...args: Parameters<typeof actual.extractDocument>) => {
      const out = await actual.extractDocument(...args);
      if (args[2] !== "fixtures/invoices/clean-pdf.pdf" || !out.fields) return out;
      const fields = { ...out.fields, unit_price: "25.80" };
      const { toExtraction } = await import("@/lib/extract/schema");
      return { ...out, fields, extraction: toExtraction(fields) };
    },
  };
});

const withoutLabels = (findings: readonly object[]) =>
  findings.map((f) => {
    const { label, ...rest } = f as Record<string, unknown>;
    void label;
    return rest;
  });

const amounts = (e: EntryView) => ({
  status: e.status,
  expected_cents: e.result.expected_cents,
  billed_cents: e.result.billed_cents,
  difference_cents: e.result.difference_cents,
  findings: withoutLabels(e.result.findings),
});

let dir: string;
const entryFor = (file: string) => listEntries().entries.find((e) => e.file_name === file)!;

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), "corrections-"));
  vi.stubEnv("DATA_DIR", dir);
  vi.stubEnv("MODEL_MODE", "replay");
  vi.stubEnv("MODEL_API_KEY", "");
  vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("network call in a test"))));
  await importFixtures();
});

afterAll(() => {
  closeDb();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  rmSync(dir, { recursive: true, force: true });
});

describe("demo check 5: correcting INV-6's misread unit price", () => {
  it("before: the misread is reconciled as the answer key's 'before' state", () => {
    const e = entryFor(CASE_FILE);
    expect(e.fields).toEqual(CASE.extracted_before);
    expect(amounts(e)).toEqual(CASE.before);
    expect(e.corrected_fields).toEqual([]);
    expect(e.history).toEqual([]);
  });

  it("after: the correction reruns reconciliation and saves the 'after' state", () => {
    const id = entryFor(CASE_FILE).id;
    const res = correctField(id, CASE.correction.field, "25.00", "Printed price is 25.00");
    expect(res.ok).toBe(true);
    const e = getEntry(id)!;
    expect(amounts(e)).toEqual(CASE.after);
    expect(e.result.count_as_payable).toBe(true);
    // The original extraction is kept; the corrected field is marked.
    expect(e.extracted).toEqual(CASE.extracted_before);
    expect(e.corrected_fields).toEqual(["unit_cents"]);
    expect(e.history).toHaveLength(1);
    const [h] = e.history;
    expect({
      field: h.field,
      old: h.old_value,
      new: h.new_value,
      status_before: h.status_before,
      status_after: h.status_after,
    }).toEqual(CASE.history_entry);
    expect(h.note).toBe("Printed price is 25.00");
    expect(h.created_at).toMatch(/^\d{4}-\d\d-\d\dT/);
  });

  it("after: totals equal the answer key's summary (INV-6 read correctly) plus the simulated failure", () => {
    const { summary } = listEntries();
    expect(summary.counts).toEqual({ ...answers.summary.counts, failed: 1 });
    expect(summary.recoverable_cents).toBe(answers.summary.recoverable_cents);
    expect(summary.excluded_cents).toBe(answers.summary.excluded_cents);
  });

  it("the correction and history survive a restart", () => {
    const before = entryFor(CASE_FILE);
    closeDb();
    const reopened = entryFor(CASE_FILE);
    expect(reopened).toEqual(before);
    expect(amounts(reopened)).toEqual(CASE.after);
  });

  it("re-importing re-applies the correction over the new extraction", async () => {
    await importFixtures();
    const e = entryFor(CASE_FILE);
    expect(e.extracted).toEqual(CASE.extracted_before);
    expect(e.fields).toEqual({ ...CASE.extracted_before, unit_cents: 2500 });
    expect(amounts(e)).toEqual(CASE.after);
    expect(e.history).toHaveLength(1);
  });
});

describe("review state", () => {
  it("mark reviewed needs a note, and a later correction sends the entry back to pending", () => {
    const id = entryFor("task/invoices/images/missing-reference.png").id;
    expect(markReviewed(id, "  ")).toMatchObject({ ok: false, status: 400 });

    const reviewed = markReviewed(id, "Asked supplier for the PO number");
    expect(reviewed.ok).toBe(true);
    let e = getEntry(id)!;
    expect(e.review_state).toBe("reviewed");
    expect(e.review_note).toBe("Asked supplier for the PO number");
    expect(e.status).toBe("unresolved");
    expect(markReviewed(id, "again")).toMatchObject({ ok: false, status: 409 });

    // Correcting a PO reference onto a missing-reference invoice (README Ambiguity 10).
    expect(correctField(id, "po_id", "PO-1", "Supplier confirmed PO-1").ok).toBe(true);
    e = getEntry(id)!;
    expect(e.review_state).toBe("pending");
    expect(e.review_note).toBeNull();
    expect(e.status).toBe("reconciled");
    expect(e.extracted).toMatchObject({ po_id: null });
    expect(e.history.map((h) => [h.field, h.old_value, h.new_value, h.status_before, h.status_after])).toEqual([
      ["review_state", "pending", "reviewed", "unresolved", "unresolved"],
      ["po_id", null, "PO-1", "unresolved", "reconciled"],
    ]);
  });
});

describe("rejected corrections change nothing", () => {
  it.each([
    ["unknown field", "price", "1.00", 400],
    ["invalid amount", "unit_cents", "abc", 400],
    ["too many decimals", "total_cents", "24.005", 400],
    ["negative quantity", "quantity", "-1", 400],
    ["blank invoice number", "invoice_number", " ", 400],
    ["unchanged value", "invoice_number", "INV-2", 400],
  ])("%s", (_name, field, value, status) => {
    const before = entryFor("task/invoices/images/wrong-price.png");
    expect(correctField(before.id, field, value)).toMatchObject({ ok: false, status });
    expect(entryFor("task/invoices/images/wrong-price.png")).toEqual(before);
  });

  it("a failed extraction has no fields to correct, and unknown entries 404", () => {
    const failed = entryFor("fixtures/simulated-failure/simulated-failure.png");
    expect(correctField(failed.id, "unit_cents", "1.00")).toMatchObject({ ok: false, status: 409 });
    expect(correctField(9999, "unit_cents", "1.00")).toMatchObject({ ok: false, status: 404 });
    expect(markReviewed(9999, "note")).toMatchObject({ ok: false, status: 404 });
  });
});

describe("routes", () => {
  type Handler = (request: Request, ctx: { params: Promise<{ id: string }> }) => Promise<Response>;
  const post = (handler: Handler, id: string, body: unknown) =>
    handler(
      new Request(`http://test/api/entries/${id}/x`, {
        method: "POST",
        body: typeof body === "string" ? body : JSON.stringify(body),
      }),
      { params: Promise.resolve({ id }) },
    );

  it("POST corrections saves a correction and returns the updated entry", async () => {
    const id = entryFor("task/invoices/images/wrong-price.png").id;
    const res = await post(postCorrection, String(id), { field: "unit_cents", value: "20.00", note: "misread" });
    expect(res.status).toBe(200);
    const { entry } = (await res.json()) as { entry: EntryView };
    expect(entry.status).toBe("discrepant"); // printed total 120.00 no longer equals 5 x 20.00
    expect(entry.result.difference_cents).toBe(0);
    expect(entry.history.at(-1)).toMatchObject({ field: "unit_cents", old_value: 2400, new_value: 2000 });
  });

  it("POST corrections rejects bad input with 400/404/409", async () => {
    const id = String(entryFor("task/invoices/images/wrong-price.png").id);
    const failed = String(entryFor("fixtures/simulated-failure/simulated-failure.png").id);
    expect((await post(postCorrection, id, { field: "unit_cents", value: "x" })).status).toBe(400);
    expect((await post(postCorrection, id, "not json")).status).toBe(400);
    expect((await post(postCorrection, "9999", { field: "sku", value: "A" })).status).toBe(404);
    expect((await post(postCorrection, "../1", { field: "sku", value: "A" })).status).toBe(404);
    expect((await post(postCorrection, failed, { field: "sku", value: "A" })).status).toBe(409);
  });

  it("POST review marks reviewed, and needs a note", async () => {
    const id = String(entryFor("task/invoices/images/clean.png").id);
    expect((await post(postReview, id, { note: "" })).status).toBe(400);
    const res = await post(postReview, id, { note: "Checks passed; OK to pay" });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { entry: EntryView }).entry.review_state).toBe("reviewed");
    expect((await post(postReview, "9999", { note: "x" })).status).toBe(404);
  });
});
