import { importFixtures, listEntries } from "@/lib/ingest";
import { loadReferences } from "@/lib/references";

// POST /api/import: batch-import the fixture folders (live or replay, from MODEL_MODE).
export async function POST() {
  const files = await importFixtures();
  return Response.json({ files, ...listEntries(), references: loadReferences() });
}
