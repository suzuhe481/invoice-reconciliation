// Live only: capture the replay responses for every fixture document.
// Usage: pnpm capture           (reads MODEL_API_KEY, and MODEL_ID if set, from .env.local)
//        pnpm capture --notes   (notes only: replays the saved extractions, drafts notes live)
//
// Runs the app's real batch import in live mode against a throwaway database,
// so each response is saved to fixtures/model-responses/<sha256>.extract.json,
// then drafts the discrepancy notes live (<input-hash>.note.json).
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
  const { generateNotes } = await import("@/lib/notes");
  try {
    const notesOnly = process.argv.includes("--notes");
    console.log(`Capturing ${notesOnly ? "notes" : "extractions and notes"} with ${modelId()}`);
    await importFixtures(process.cwd(), notesOnly ? "replay" : "live");
    await generateNotes("live");
    for (const e of listEntries().entries) {
      const reason = "failed" in e.fields ? ` (${e.fields.reason})` : "";
      console.log(`${e.file_name}: ${e.source} -> ${e.status}${reason}`);
      if (e.note) console.log(`  note (${e.note.source}): ${e.note.text ?? e.note.error}`);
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
