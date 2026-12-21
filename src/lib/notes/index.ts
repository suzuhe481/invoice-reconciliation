import { getDb } from "@/lib/db";
import { modelMode, type ModelMode } from "@/lib/extract";
import type { Extraction, ReconciliationResult } from "@/lib/reconcile";
import { draftNote } from "./draft";
import { inputHash, noteInput } from "./input";

// AI discrepancy notes (issue #7). The model only drafts text from findings the
// engine already produced; nothing here reads or writes status or result.

export { NOTE_PROMPT_VERSION } from "./prompt";
export { currentNote, type NoteView } from "./store";
export type { NoteSource } from "./draft";

/**
 * Draft a note for every discrepant or unresolved entry whose current findings
 * have no note yet. Idempotent: an entry with a note for the same input is
 * skipped. Failures are stored too, so they show in the row. Live mode retries
 * an earlier failure; replay doesn't, because replaying again can't change it.
 */
export async function generateNotes(mode: ModelMode = modelMode()): Promise<void> {
  const db = getDb();
  const rows = db.prepare("SELECT id, current_fields, result FROM entries ORDER BY id").all() as {
    id: number;
    current_fields: string;
    result: string;
  }[];
  const done = db.prepare(
    mode === "live"
      ? "SELECT 1 FROM notes WHERE entry_id = ? AND input_hash = ? AND text IS NOT NULL LIMIT 1"
      : "SELECT 1 FROM notes WHERE entry_id = ? AND input_hash = ? LIMIT 1",
  );
  const insert = db.prepare(
    `INSERT INTO notes (entry_id, input_hash, source, model, prompt_version, text, error, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const row of rows) {
    const input = noteInput(
      JSON.parse(row.current_fields) as Extraction,
      JSON.parse(row.result) as ReconciliationResult,
    );
    if (!input) continue;
    if (done.get(row.id, inputHash(input))) continue;
    const note = await draftNote(input, mode);
    insert.run(row.id, note.input_hash, note.source, note.model, note.prompt_version, note.text, note.error, new Date().toISOString());
  }
}
