import { importFixtures, listEntries } from "@/lib/ingest";

// POST /api/import: batch-import the fixture folders (live or replay, from MODEL_MODE).
export async function POST() {
  const files = await importFixtures();
  return Response.json({ files, ...listEntries() });
}
