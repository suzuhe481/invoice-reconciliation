import { getDb } from "@/lib/db";
import { getEntry, reconcileAll, type EntryView } from "@/lib/ingest";
import { isFailure } from "@/lib/reconcile";
import type { Status } from "@/lib/reconcile";
import { isCorrectableField, parseCorrection } from "./fields";
import { REVIEW_FIELD } from "./history";

// Reviewer actions on a stored entry. A correction changes the current fields
// and reruns the engine over every entry (duplicates and totals can change
// too); the original extraction row is never touched. Each action is one
// transaction and leaves a history row.

export { CORRECTABLE_FIELDS, isCorrectableField, parseCorrection } from "./fields";
export type { CorrectableField } from "./fields";
export { listHistory, REVIEW_FIELD, type HistoryItem } from "./history";

export type ActionResult =
  | { ok: true; entry: EntryView }
  | { ok: false; status: 400 | 404 | 409; error: string };

const now = () => new Date().toISOString();
const blankToNull = (note: string | null | undefined) => (note?.trim() ? note.trim() : null);

/** Correct one extracted field, rerun reconciliation and save the new result. */
export function correctField(entryId: number, field: unknown, text: unknown, note?: string | null): ActionResult {
  if (!isCorrectableField(field)) return { ok: false, status: 400, error: `Unknown field: ${String(field)}` };
  if (typeof text !== "string") return { ok: false, status: 400, error: "Value must be text" };
  const parsed = parseCorrection(field, text);
  if (!parsed.ok) return { ok: false, status: 400, error: parsed.error };

  const db = getDb();
  return db.transaction((): ActionResult => {
    const entry = getEntry(entryId);
    if (!entry) return { ok: false, status: 404, error: "Entry not found" };
    if (isFailure(entry.fields)) {
      return { ok: false, status: 409, error: "Extraction failed, so there are no fields to correct" };
    }
    const old = entry.fields[field];
    if (old === parsed.value) return { ok: false, status: 400, error: "Value is unchanged" };

    const fields = { ...entry.fields, [field]: parsed.value };
    // A correction changes the numbers a review was based on: review again.
    db.prepare(
      `UPDATE entries SET current_fields = ?, review_state = 'pending', review_note = NULL, updated_at = ?
       WHERE id = ?`,
    ).run(JSON.stringify(fields), now(), entryId);
    reconcileAll();
    const { status: after } = db.prepare("SELECT status FROM entries WHERE id = ?").get(entryId) as {
      status: Status;
    };
    insertHistory(entryId, field, JSON.stringify(old), JSON.stringify(parsed.value), note, entry.status, after);
    return { ok: true, entry: getEntry(entryId)! };
  })();
}

/** Mark an entry reviewed with a note. Separate from its status. */
export function markReviewed(entryId: number, note: unknown): ActionResult {
  const text = typeof note === "string" ? blankToNull(note) : null;
  if (!text) return { ok: false, status: 400, error: "A review note is required" };
  const db = getDb();
  return db.transaction((): ActionResult => {
    const entry = getEntry(entryId);
    if (!entry) return { ok: false, status: 404, error: "Entry not found" };
    if (entry.review_state === "reviewed") return { ok: false, status: 409, error: "Already reviewed" };
    db.prepare("UPDATE entries SET review_state = 'reviewed', review_note = ?, updated_at = ? WHERE id = ?").run(
      text,
      now(),
      entryId,
    );
    insertHistory(entryId, REVIEW_FIELD, '"pending"', '"reviewed"', text, entry.status, entry.status);
    return { ok: true, entry: getEntry(entryId)! };
  })();
}

function insertHistory(
  entryId: number,
  field: string,
  oldValue: string,
  newValue: string,
  note: string | null | undefined,
  before: Status,
  after: Status,
) {
  getDb()
    .prepare(
      `INSERT INTO corrections (entry_id, field, old_value, new_value, note, status_before, status_after, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(entryId, field, oldValue, newValue, blankToNull(note), before, after, now());
}
