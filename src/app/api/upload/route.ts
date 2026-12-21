import { getEntry, ingestFile } from "@/lib/ingest";
import { generateNotes } from "@/lib/notes";

const MAX_BYTES = 10 * 1024 * 1024;

// POST /api/upload: one invoice (PNG, JPEG or PDF) as multipart field "file".
export async function POST(request: Request) {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ error: "Expected multipart/form-data" }, { status: 400 });
  }
  const file = form.get("file");
  if (!(file instanceof File)) {
    return Response.json({ error: 'Missing file field "file"' }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return Response.json({ error: "File is larger than 10 MB" }, { status: 413 });
  }
  // An unreadable file is still stored and shows as a failed entry.
  const { id } = await ingestFile(new Uint8Array(await file.arrayBuffer()), file.name);
  await generateNotes(); // never changes status
  return Response.json({ entry: getEntry(id) });
}
