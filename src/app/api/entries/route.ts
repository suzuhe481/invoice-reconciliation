import { connection } from "next/server";
import { listEntries } from "@/lib/ingest";

// GET /api/entries: every stored entry with its reconciliation result, plus summary totals.
export async function GET() {
  await connection(); // read the database on every request, never at build time
  return Response.json(listEntries());
}
