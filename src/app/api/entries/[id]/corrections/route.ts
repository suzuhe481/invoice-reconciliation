import { correctField } from "@/lib/corrections";
import { getEntry } from "@/lib/ingest";
import { generateNotes } from "@/lib/notes";

// POST /api/entries/:id/corrections  { field, value, note? }
// Corrects one extracted field, reruns reconciliation and saves the result.
// The engine in src/lib/reconcile decides the new status; afterwards, notes are
// drafted for any flagged entry whose findings changed (no effect on status).
export async function POST(request: Request, { params }: RouteContext<"/api/entries/[id]/corrections">) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) return Response.json({ error: "Entry not found" }, { status: 404 });
  const body = (await request.json().catch(() => null)) as { field?: unknown; value?: unknown; note?: unknown } | null;
  if (!body) return Response.json({ error: "Expected a JSON body" }, { status: 400 });
  const note = typeof body.note === "string" ? body.note : null;
  const result = correctField(Number(id), body.field, body.value, note);
  if (result.ok) await generateNotes();
  return result.ok
    ? Response.json({ entry: getEntry(Number(id)) })
    : Response.json({ error: result.error }, { status: result.status });
}
