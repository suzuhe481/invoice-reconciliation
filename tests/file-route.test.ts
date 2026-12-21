import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/entries/[id]/file/route";
import { closeDb } from "@/lib/db";
import { ingestFile } from "@/lib/ingest";

// The preview route serves the stored document of an entry, and nothing else.

let dir: string;
beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), "file-route-"));
  vi.stubEnv("DATA_DIR", dir);
  vi.stubEnv("MODEL_MODE", "replay");
  vi.stubEnv("MODEL_API_KEY", "");
  vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("network call in a test"))));
});

afterAll(() => {
  closeDb();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  rmSync(dir, { recursive: true, force: true });
});

const get = (id: string) => GET(new Request(`http://test/api/entries/${id}/file`), { params: Promise.resolve({ id }) });

describe("GET /api/entries/:id/file", () => {
  it("returns the stored PNG with its media type", async () => {
    const bytes = readFileSync("task/invoices/images/clean.png");
    const entry = await ingestFile(bytes, "clean.png");
    const res = await get(String(entry.id));
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("image/png");
    expect(Buffer.from(await res.arrayBuffer()).equals(bytes)).toBe(true);
  });

  it("404s for an unknown or malformed entry id", async () => {
    expect((await get("9999")).status).toBe(404);
    expect((await get("../app.db")).status).toBe(404);
  });

  it("404s for an unreadable upload", async () => {
    const entry = await ingestFile(Buffer.from("not an invoice"), "notes.txt");
    expect((await get(String(entry.id))).status).toBe(404);
  });
});
