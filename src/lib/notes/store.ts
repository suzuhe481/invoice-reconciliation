import { getDb } from "@/lib/db";
import type { Extraction, ReconciliationResult } from "@/lib/reconcile";
import type { NoteSource } from "./draft";
import { inputHash, noteInput } from "./input";

export type NoteView = {
  source: NoteSource;
  model: string | null;
  prompt_version: string | null;
  text: string | null;
  error: string | null;
  created_at: string;
};

/**
 * The note for an entry's current findings: the latest attempt whose input
 * hash matches them. null when the entry gets no note or none was drafted yet.
 */
export function currentNote(entryId: number, fields: Extraction, result: ReconciliationResult): NoteView | null {
  const input = noteInput(fields, result);
  if (!input) return null;
  const row = getDb()
    .prepare(
      `SELECT source, model, prompt_version, text, error, created_at FROM notes
       WHERE entry_id = ? AND input_hash = ? ORDER BY id DESC LIMIT 1`,
    )
    .get(entryId, inputHash(input)) as NoteView | undefined;
  return row ?? null;
}
