import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { closeDb } from "@/lib/db";
import { importFixtures, listEntries, type EntryView } from "@/lib/ingest";
import { loadReferences } from "@/lib/references";
import {
  calculationSteps,
  filterEntries,
  matchedRecords,
  money,
  moneyOrDash,
  signedMoney,
  sourceLabel,
  STATUS_META,
  tooltipFor,
} from "@/lib/queue/view";

// What the review queue shows for the four seed invoices, after a replay-mode
// import. Expected strings are written by hand from expected-results.json.

const answers = JSON.parse(readFileSync("fixtures/expected-results.json", "utf8")) as {
  invoices: { file_id: string; file: string; status: string }[];
};
const fileOf = (id: string) => answers.invoices.find((a) => a.file_id === id)!.file;

let dir: string;
let entries: EntryView[];
const references = loadReferences();

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), "queue-"));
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

const seed = (id: string) => entries.find((e) => e.file_name === fileOf(id))!;

describe("seed invoices in the queue", () => {
  it("INV-1 clean: green tick, matches PO-1 and RC-1, no difference", () => {
    const e = seed("clean");
    expect(STATUS_META[e.status].icon).toBe("✓");
    expect(tooltipFor(e.result)).toBe("Matches PO and receipt");
    const { po, receipts } = matchedRecords(e.result, references);
    expect(po?.po_id).toBe("PO-1");
    expect(receipts.map((r) => r.receipt_id)).toEqual(["RC-1"]);
    expect(calculationSteps(e, references)).toEqual([
      "Expected = 5 ordered × $20.00 agreed price = $100.00 (10000¢)",
      "Billed = 5 billed × $20.00 billed price = $100.00 (10000¢)",
      "Difference = billed − expected = $0.00 (0¢, no difference)",
    ]);
  });

  it("INV-2 wrong price: red cross, unit price too high, +2000 cents", () => {
    const e = seed("wrong-price");
    expect(STATUS_META[e.status].icon).toBe("✕");
    expect(tooltipFor(e.result)).toBe("Unit price too high");
    expect(matchedRecords(e.result, references).po?.po_id).toBe("PO-2");
    expect(moneyOrDash(e.result.difference_cents, true)).toBe("+$20.00");
    expect(calculationSteps(e, references)).toEqual([
      "Expected = 5 ordered × $20.00 agreed price = $100.00 (10000¢)",
      "Billed = 5 billed × $24.00 billed price = $120.00 (12000¢)",
      "Difference = billed − expected = +$20.00 (+2000¢, overcharge)",
    ]);
  });

  it("duplicate INV-1: grey copy icon, duplicate of INV-1", () => {
    const e = seed("duplicate");
    expect(STATUS_META[e.status].icon).toBe("⧉");
    expect(tooltipFor(e.result)).toBe("Duplicate of INV-1");
    expect(e.result.duplicate_of).toBe(String(seed("clean").id));
  });

  it("INV-3 missing reference: amber question mark, no expected amount or difference", () => {
    const e = seed("missing-reference");
    expect(STATUS_META[e.status].icon).toBe("?");
    expect(tooltipFor(e.result)).toBe("Missing PO reference");
    expect(matchedRecords(e.result, references)).toEqual({ po: null, receipts: [] });
    expect(moneyOrDash(e.result.expected_cents)).toBe("–");
    expect(moneyOrDash(e.result.difference_cents, true)).toBe("–");
    expect(calculationSteps(e, references)).toEqual([
      "Billed = 5 billed × $20.00 billed price = $100.00 (10000¢)",
      "Expected: not calculated, because no purchase order was matched",
    ]);
  });

  it("the simulated failure: grey warning, no calculation, labelled", () => {
    const e = entries.find((x) => x.status === "failed")!;
    expect(STATUS_META[e.status].icon).toBe("⚠");
    expect(tooltipFor(e.result)).toBe("Extraction failed – retry");
    expect(calculationSteps(e, references)).toEqual([]);
    expect(sourceLabel(e.source)).toBe("simulated failure");
  });
});

describe("helpers", () => {
  it("filters by status and keeps every entry for All", () => {
    expect(filterEntries(entries, "all")).toHaveLength(entries.length);
    const counts = listEntries().summary.counts;
    for (const s of ["reconciled", "discrepant", "unresolved", "duplicate", "failed"] as const) {
      const rows = filterEntries(entries, s);
      expect(rows).toHaveLength(counts[s]);
      expect(rows.every((r) => r.status === s)).toBe(true);
    }
  });

  it("formats cents without floating point", () => {
    expect(money(2400)).toBe("$24.00");
    expect(money(-240)).toBe("-$2.40");
    expect(signedMoney(2000)).toBe("+$20.00");
    expect(signedMoney(0)).toBe("$0.00");
  });

  it("labels every source", () => {
    expect(sourceLabel("live")).toBe("live");
    expect(sourceLabel("replayed")).toBe("replayed");
    expect(sourceLabel(null)).toBe("not sent to model");
  });
});
