import { readFile } from "node:fs/promises";
import path from "node:path";
import { dataDir } from "@/lib/db";
import { getEntry } from "@/lib/ingest";

// GET /api/entries/:id/file: the stored invoice document, for the preview.
// The path comes from the database, never from the request.
export async function GET(_request: Request, { params }: RouteContext<"/api/entries/[id]/file">) {
  const { id } = await params;
  const entry = /^\d+$/.test(id) ? getEntry(Number(id)) : null;
  if (!entry) return Response.json({ error: "Entry not found" }, { status: 404 });
  if (!entry.media_type) {
    return Response.json({ error: "The file is not a PNG, JPEG or PDF" }, { status: 404 });
  }
  let bytes: Buffer;
  try {
    bytes = await readFile(path.join(dataDir(), entry.file_path));
  } catch {
    return Response.json({ error: "Stored file is missing" }, { status: 404 });
  }
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": entry.media_type,
      "Content-Disposition": "inline",
      "Cache-Control": "private, no-cache",
    },
  });
}
