// Live only: capture the replay responses for every fixture document.
// Usage: pnpm capture   (reads MODEL_API_KEY, and MODEL_ID if set, from .env.local)
//
// Runs the app's real batch import in live mode against a throwaway database,
// so each response is saved to fixtures/model-responses/<sha256>.extract.json.
// The simulated failure fixture is skipped by design (its file is hand-written).
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

async function main() {
  if (!process.env.MODEL_API_KEY) throw new Error("MODEL_API_KEY is not set (put it in .env.local)");
  const dir = mkdtempSync(path.join(tmpdir(), "capture-"));
  process.env.DATA_DIR = dir;
  const { closeDb } = await import("@/lib/db");
  const { importFixtures, listEntries } = await import("@/lib/ingest");
  const { modelId } = await import("@/lib/extract");
  try {
    console.log(`Capturing with ${modelId()}`);
    await importFixtures(process.cwd(), "live");
    for (const e of listEntries().entries) {
      const reason = "failed" in e.fields ? ` (${e.fields.reason})` : "";
      console.log(`${e.file_name}: ${e.source} -> ${e.status}${reason}`);
    }
  } finally {
    closeDb();
    rmSync(dir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error((error as Error).message);
  process.exit(1);
});
