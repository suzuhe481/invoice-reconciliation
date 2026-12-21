import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { closeDb, getDb } from "@/lib/db";
import { importFixtures, ingestFile, listEntries, type EntryView } from "@/lib/ingest";
import { generateNotes } from "@/lib/notes";

// Full pipeline in replay mode: the fixture documents go in, the saved model
// responses are replayed, the engine reconciles, SQLite stores the entries.
// Checked against the hand-written answer key, never against app output.

type Expected = {
  file_id: string;
  file: string;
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
const answers = JSON.parse(readFileSync("fixtures/expected-results.json", "utf8")) as {
  invoices: Expected[];
  summary: { counts: Record<string, number>; recoverable_cents: number; excluded_cents: number };
};

const SIMULATED = "fixtures/simulated-failure/simulated-failure.png";
let dir: string;
let entries: EntryView[];

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), "ingest-"));
  vi.stubEnv("DATA_DIR", dir);
  vi.stubEnv("MODEL_MODE", "replay");
  vi.stubEnv("MODEL_API_KEY", "");
  vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("network call in a test"))));
  await importFixtures();
  entries = listEntries().entries;
});

afterAll(() => {
  closeDb();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  rmSync(dir, { recursive: true, force: true });
});

const byFile = (file: string) => entries.find((e) => e.file_name === file)!;
const fileIdOf = (entryId: string) =>
  answers.invoices.find((a) => byFile(a.file)?.id === Number(entryId))?.file_id;

describe("batch import in replay mode", () => {
  it("stores one entry per fixture document, all replayed except the simulated failure", () => {
    expect(entries.map((e) => e.file_name).sort()).toEqual(
      [...answers.invoices.map((a) => a.file), SIMULATED].sort(),
    );
    for (const e of entries.filter((e) => e.file_name !== SIMULATED)) {
      expect(e.source, e.file_name).toBe("replayed");
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each(answers.invoices)("$file_id matches the answer key", (answer) => {
    const { result } = byFile(answer.file);
    expect(result.status).toBe(answer.status);
    expect(result.count_as_payable).toBe(answer.count_as_payable);
    for (const key of [
      "matched_po",
      "matched_receipt",
      "expected_cents",
      "billed_cents",
      "difference_cents",
    ] as const) {
      if (key in answer) expect(result[key], key).toBe(answer[key]);
    }
    if (answer.duplicate_of) expect(fileIdOf(result.duplicate_of!)).toBe(answer.duplicate_of);
    const findings = result.findings.map((f) => {
      const { label, ...rest } = f as Record<string, unknown>;
      void label;
      if ("original_file_id" in rest) rest.original_file_id = fileIdOf(String(rest.original_file_id));
      return rest;
    });
    expect(findings).toEqual(answer.findings);
  });

  it("the simulated failure is failed and labelled, and the batch carried on", () => {
    const e = byFile(SIMULATED);
    expect(e.source).toBe("simulated failure");
    expect(e.status).toBe("failed");
    expect(e.result.findings[0]).toMatchObject({ code: "EXTRACTION_FAILED" });
    // Every other document after it in the batch order was still processed.
    expect(entries.filter((x) => x.status !== "failed")).toHaveLength(answers.invoices.length);
  });

  it("summary equals the answer key's totals plus the one simulated failure", () => {
    const { summary } = listEntries();
    expect(summary.counts).toEqual({ ...answers.summary.counts, failed: 1 });
    expect(summary.recoverable_cents).toBe(answers.summary.recoverable_cents);
    expect(summary.excluded_cents).toBe(answers.summary.excluded_cents);
  });
});

describe("discrepancy notes in replay mode", () => {
  beforeAll(async () => {
    await generateNotes();
    entries = listEntries().entries;
  });

  const flagged = () => entries.filter((e) => e.status === "discrepant" || e.status === "unresolved");

  it("every flagged fixture has a replayed note; other rows have none", () => {
    expect(flagged().map((e) => e.fields).map((f) => ("failed" in f ? null : f.invoice_number)).sort()).toEqual([
      "INV-2",
      "INV-3",
      "INV-4",
      "INV-5",
    ]);
    for (const e of flagged()) {
      expect(e.note, e.file_name).toMatchObject({ source: "replayed", error: null, prompt_version: "note-v1" });
      expect(e.note!.text!.length).toBeGreaterThan(0);
    }
    for (const e of entries.filter((x) => !flagged().includes(x))) expect(e.note, e.file_name).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("each note cites its own invoice number and only IDs from its findings", () => {
    const ID = /\b(?:INV-\d+|PO-\d+|RC-\d+|S\d+)\b/g;
    for (const e of flagged()) {
      if ("failed" in e.fields) throw new Error("flagged entries have fields");
      const text = e.note!.text!;
      expect(text).toContain(e.fields.invoice_number);
      const known = [e.fields.invoice_number, e.fields.supplier_id, e.fields.po_id, e.result.matched_po, e.result.matched_receipt]
        .concat(e.result.findings.flatMap((f) => ("po_supplier_id" in f ? [f.po_supplier_id] : [])));
      for (const id of text.match(ID) ?? []) expect(known, `${id} in ${e.file_name}`).toContain(id);
    }
  });

  it("drafting notes changes no status or result, and running again adds no rows", async () => {
    const before = entries.map(({ status, result }) => ({ status, result }));
    const count = () => (getDb().prepare("SELECT COUNT(*) AS n FROM notes").get() as { n: number }).n;
    const n = count();
    await generateNotes();
    expect(count()).toBe(n);
    expect(listEntries().entries.map(({ status, result }) => ({ status, result }))).toEqual(before);
  });

  it("insights name PO reference problems as the most common finding", () => {
    expect(listEntries().insights.top).toMatchObject({ category: "po_reference", invoices: ["INV-3", "INV-5"] });
  });
});

describe("persistence", () => {
  it("re-importing the same files updates entries instead of adding invoices", async () => {
    await importFixtures();
    const again = listEntries().entries;
    expect(again.map((e) => e.id)).toEqual(entries.map((e) => e.id));
    expect(again.map((e) => e.status)).toEqual(entries.map((e) => e.status));
    // Each attempt is kept as its own extraction row.
    const { n } = getDb().prepare("SELECT COUNT(*) AS n FROM extractions").get() as { n: number };
    expect(n).toBe(entries.length * 2);
  });

  it("entries survive closing and reopening the database (restart)", () => {
    closeDb();
    const reopened = listEntries().entries;
    expect(reopened.map(({ id, status, result }) => ({ id, status, result }))).toEqual(
      entries.map(({ id, status, result }) => ({ id, status, result })),
    );
  });

  it("an unreadable upload is stored as a failed entry with no model call", async () => {
    const entry = await ingestFile(Buffer.from("not an invoice"), "notes.txt");
    expect(entry.status).toBe("failed");
    expect(entry.source).toBeNull();
    expect(entry.fields).toEqual({ failed: true, reason: "Unreadable file: not a PNG, JPEG or PDF" });
  });
});
