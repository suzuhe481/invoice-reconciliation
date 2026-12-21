import { markReviewed } from "@/lib/corrections";

// POST /api/entries/:id/review  { note }
// Marks the entry reviewed (pending -> reviewed). Its status is unchanged.
export async function POST(request: Request, { params }: RouteContext<"/api/entries/[id]/review">) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) return Response.json({ error: "Entry not found" }, { status: 404 });
  const body = (await request.json().catch(() => null)) as { note?: unknown } | null;
  if (!body) return Response.json({ error: "Expected a JSON body" }, { status: 400 });
  const result = markReviewed(Number(id), body.note);
  return result.ok
    ? Response.json({ entry: result.entry })
    : Response.json({ error: result.error }, { status: result.status });
}
