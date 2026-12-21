import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { draftNote } from "@/lib/notes/draft";
import { allowedIds, inputHash, noteInput } from "@/lib/notes/input";
import { checkNote } from "@/lib/notes/validate";
import type { ExtractedInvoice, ReconciliationResult } from "@/lib/reconcile";

// Discrepancy notes in replay mode. No API key and no network.

const INV2: ExtractedInvoice = {
  invoice_number: "INV-2",
  supplier_id: "S1",
  po_id: "PO-2",
  sku: "CAB-1",
  quantity: 5,
  unit_cents: 2400,
  total_cents: 12000,
};

const discrepant: ReconciliationResult = {
  file_id: "2",
  status: "discrepant",
  findings: [{ code: "PRICE_MISMATCH", label: "Unit price too high", billed_unit_cents: 2400, agreed_unit_cents: 2000 }],
  matched_po: "PO-2",
  matched_receipt: "RC-2",
  expected_cents: 10000,
  billed_cents: 12000,
  difference_cents: 2000,
  count_as_payable: true,
  duplicate_of: null,
};

let responses: string;

beforeEach(() => {
  vi.stubEnv("MODEL_API_KEY", "");
  vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("network call in a test"))));
  responses = mkdtempSync(path.join(tmpdir(), "notes-"));
  vi.stubEnv("MODEL_RESPONSES_DIR", responses);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  rmSync(responses, { recursive: true, force: true });
});

const save = (hash: string, body: object) =>
  writeFileSync(path.join(responses, `${hash}.note.json`), JSON.stringify({ task: "note", ...body }));

describe("noteInput", () => {
  it("is built only for discrepant and unresolved entries", () => {
    expect(noteInput(INV2, discrepant)).not.toBeNull();
    expect(noteInput(INV2, { ...discrepant, status: "unresolved" })).not.toBeNull();
    for (const status of ["reconciled", "duplicate", "failed"] as const) {
      expect(noteInput(INV2, { ...discrepant, status })).toBeNull();
    }
    expect(noteInput({ failed: true, reason: "x" }, discrepant)).toBeNull();
  });

  it("carries the verified amounts already formatted, and the record IDs", () => {
    const input = noteInput(INV2, discrepant)!;
    expect(input).toMatchObject({
      invoice_number: "INV-2",
      matched_po: "PO-2",
      matched_receipts: ["RC-2"],
      expected: "$100.00 (10000 cents)",
      billed: "$120.00 (12000 cents)",
      difference: "+$20.00 (2000 cents)",
      counts_toward_recoverable_total: true,
    });
    expect([...allowedIds(input)].sort()).toEqual(["CAB-1", "INV-2", "PO-2", "RC-2", "S1"]);
  });

  it("an unresolved invoice never counts toward the recoverable total", () => {
    const input = noteInput(INV2, { ...discrepant, status: "unresolved" })!;
    expect(input.counts_toward_recoverable_total).toBe(false);
  });

  it("hashes the same input the same way, and different findings differently", () => {
    const a = inputHash(noteInput(INV2, discrepant)!);
    expect(inputHash(noteInput({ ...INV2 }, { ...discrepant })!)).toBe(a);
    expect(inputHash(noteInput(INV2, { ...discrepant, difference_cents: 1999 })!)).not.toBe(a);
  });
});

describe("checkNote", () => {
  const allowed = new Set(["INV-2", "S1", "PO-2", "RC-2"]);

  it("accepts a note that cites only the given IDs", () => {
    expect(checkNote(" Invoice INV-2 from S1 matched PO-2 and RC-2. ", allowed)).toEqual({
      ok: true,
      text: "Invoice INV-2 from S1 matched PO-2 and RC-2.",
    });
  });

  it("rejects an ID that is not in the findings", () => {
    expect(checkNote("Invoice INV-2 likely belongs to PO-1.", allowed)).toEqual({
      ok: false,
      error: "Invalid note: cites IDs not in the findings (PO-1)",
    });
  });

  it("rejects language that treats a discrepancy as wrongdoing", () => {
    expect(checkNote("INV-2 looks like fraud.", allowed)).toMatchObject({ ok: false });
    expect(checkNote("The supplier deliberately overbilled on INV-2.", allowed)).toMatchObject({ ok: false });
  });

  it("rejects an empty note", () => {
    expect(checkNote("  ", allowed)).toEqual({ ok: false, error: "Invalid note: empty" });
  });
});

describe("draftNote (replay)", () => {
  const input = noteInput(INV2, discrepant)!;
  const hash = inputHash(input);

  it("replays a saved note and labels it replayed", async () => {
    save(hash, { model: "m", prompt_version: "note-v1", raw_response: "Invoice INV-2 matched PO-2.", stop_reason: "end_turn" });
    const note = await draftNote(input, "replay");
    expect(note).toMatchObject({ source: "replayed", text: "Invoice INV-2 matched PO-2.", error: null, input_hash: hash });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("fails clearly when nothing was saved for these findings", async () => {
    const note = await draftNote(input, "replay");
    expect(note).toMatchObject({ source: "replayed", text: null, error: "No saved note for these findings (replay mode)" });
  });

  it("a saved note that cites an invented ID is rejected", async () => {
    save(hash, { model: "m", prompt_version: "note-v1", raw_response: "INV-2 should be checked against PO-9." });
    const note = await draftNote(input, "replay");
    expect(note.text).toBeNull();
    expect(note.error).toContain("PO-9");
  });

  it("a simulated failure is labelled, in replay and live mode", async () => {
    save(hash, { simulated: true, error: "Simulated failure: AI error 529", model: null, prompt_version: null, raw_response: null });
    for (const mode of ["replay", "live"] as const) {
      expect(await draftNote(input, mode)).toMatchObject({ source: "simulated failure", text: null });
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it("live mode without a key fails without calling out", async () => {
    const note = await draftNote(input, "live");
    expect(note).toMatchObject({ source: "live", text: null, error: "AI unavailable: MODEL_API_KEY is not set" });
    expect(fetch).not.toHaveBeenCalled();
  });
});
