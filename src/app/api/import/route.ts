import { importFixtures, listEntries } from "@/lib/ingest";
import { generateNotes } from "@/lib/notes";
import { loadReferences } from "@/lib/references";

// POST /api/import: batch-import the fixture folders (live or replay, from MODEL_MODE),
// then draft discrepancy notes for flagged entries.
export async function POST() {
  const files = await importFixtures();
  await generateNotes(); // AI drafts for discrepant and unresolved entries; never changes status
  return Response.json({ files, ...listEntries(), references: loadReferences() });
}
