import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sha256 } from "@/lib/extract/document";
import { extractDocument } from "@/lib/extract";

// Replay-mode extraction. No API key and no network: fetch is stubbed to fail
// the test if anything tries to call out.

const SIMULATED = "fixtures/simulated-failure/simulated-failure.png";
let responses: string;

beforeEach(() => {
  vi.stubEnv("MODEL_API_KEY", "");
  vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("network call in a test"))));
  responses = mkdtempSync(path.join(tmpdir(), "responses-"));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  rmSync(responses, { recursive: true, force: true });
});

const useResponses = (dir: string) => vi.stubEnv("MODEL_RESPONSES_DIR", dir);

describe("extractDocument", () => {
  it("fails an unreadable file without asking the model", async () => {
    const bytes = Buffer.from("plain text, not an invoice");
    const out = await extractDocument(bytes, sha256(bytes), "notes.txt", "live");
    expect(out.extraction).toEqual({ failed: true, reason: "Unreadable file: not a PNG, JPEG or PDF" });
    expect(out.source).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("replay: fails clearly when no response was saved for the file", async () => {
    useResponses(responses);
    const bytes = readFileSync("task/invoices/images/clean.png");
    const out = await extractDocument(bytes, sha256(bytes), "clean.png", "replay");
    expect(out.source).toBe("replayed");
    expect(out.extraction).toEqual({
      failed: true,
      reason: "No saved response for this file (replay mode)",
    });
  });

  it("replay: parses a saved response with the same schema and converts to cents", async () => {
    useResponses(responses);
    const bytes = readFileSync("task/invoices/images/wrong-price.png");
    const sha = sha256(bytes);
    const raw = JSON.stringify({
      invoice_number: "INV-2",
      supplier_id: "S1",
      po_id: "PO-2",
      sku: "CAB-1",
      quantity: 5,
      unit_price: "24.00",
      total: "120.00",
    });
    writeFileSync(
      path.join(responses, `${sha}.extract.json`),
      JSON.stringify({ task: "extract", model: "m", prompt_version: "v", raw_response: raw }),
    );
    const out = await extractDocument(bytes, sha, "wrong-price.png", "replay");
    expect(out.source).toBe("replayed");
    expect(out.extraction).toMatchObject({ unit_cents: 2400, total_cents: 12000, po_id: "PO-2" });
  });

  it("replay: a saved response that breaks the schema is a failed extraction", async () => {
    useResponses(responses);
    const bytes = readFileSync("task/invoices/images/clean.png");
    const sha = sha256(bytes);
    writeFileSync(
      path.join(responses, `${sha}.extract.json`),
      JSON.stringify({ task: "extract", model: "m", prompt_version: "v", raw_response: "{\"oops\":" }),
    );
    const out = await extractDocument(bytes, sha, "clean.png", "replay");
    expect(out.extraction).toEqual({ failed: true, reason: "Invalid model output: not JSON" });
  });

  it.each(["replay", "live"] as const)(
    "%s: the simulated failure fixture is failed and labelled 'simulated failure'",
    async (mode) => {
      const bytes = readFileSync(SIMULATED);
      const out = await extractDocument(bytes, sha256(bytes), SIMULATED, mode);
      expect(out.source).toBe("simulated failure");
      expect(out.extraction).toMatchObject({ failed: true });
      expect((out.extraction as { reason: string }).reason).toMatch(/^Simulated failure/);
      expect(fetch).not.toHaveBeenCalled();
    },
  );

  it("live with no MODEL_API_KEY fails as 'AI unavailable' without a network call", async () => {
    useResponses(responses);
    const bytes = readFileSync("task/invoices/images/clean.png");
    const out = await extractDocument(bytes, sha256(bytes), "clean.png", "live");
    expect(out.source).toBe("live");
    expect(out.extraction).toEqual({
      failed: true,
      reason: "AI unavailable: MODEL_API_KEY is not set",
    });
    expect(fetch).not.toHaveBeenCalled();
  });
});
