import { connection } from "next/server";
import { listEntries } from "@/lib/ingest";
import { loadReferences } from "@/lib/references";

// GET /api/entries: every stored entry with its reconciliation result, summary
// totals, and the reference tables so the UI can show the matched PO and receipt.
export async function GET() {
  await connection(); // read the database on every request, never at build time
  return Response.json({ ...listEntries(), references: loadReferences() });
}
