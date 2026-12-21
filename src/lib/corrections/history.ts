import { getDb } from "@/lib/db";
import type { Status } from "@/lib/reconcile/types";
import type { FieldValue } from "./fields";

// Reading the corrections table. A row is either a field correction (field is
// an invoice field) or a review event (field = "review_state").

export const REVIEW_FIELD = "review_state";

export type HistoryItem = {
  id: number;
  /** An invoice field, or "review_state" for "Mark reviewed". */
  field: string;
  old_value: FieldValue | string | null;
  new_value: FieldValue | string | null;
  note: string | null;
  status_before: Status | null;
  status_after: Status | null;
  created_at: string;
};

type HistoryRow = Omit<HistoryItem, "old_value" | "new_value"> & {
  old_value: string | null;
  new_value: string | null;
};

const decode = (value: string | null) => (value === null ? null : (JSON.parse(value) as FieldValue | string | null));

/** Every correction and review of an entry, oldest first. */
export function listHistory(entryId: number): HistoryItem[] {
  const rows = getDb()
    .prepare(
      `SELECT id, field, old_value, new_value, note, status_before, status_after, created_at
       FROM corrections WHERE entry_id = ? ORDER BY id`,
    )
    .all(entryId) as HistoryRow[];
  return rows.map((row) => ({ ...row, old_value: decode(row.old_value), new_value: decode(row.new_value) }));
}
