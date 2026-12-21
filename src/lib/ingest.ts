import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { dataDir, getDb } from "@/lib/db";
import { detectMediaType, EXTENSIONS, sha256 } from "@/lib/extract/document";
import { extractDocument, type ExtractionSource, type ModelMode } from "@/lib/extract";
import { reconcileBatch, summarize } from "@/lib/reconcile";
import type { Extraction, ReconciliationResult, Status, Summary } from "@/lib/reconcile";
import { loadReferences } from "@/lib/references";
import { correctedFields, overlayCorrections, type CorrectableField, type FieldCorrection } from "@/lib/corrections/fields";
import { listHistory, type HistoryItem } from "@/lib/corrections/history";
import { toExtraction, type InvoiceFields } from "@/lib/extract/schema";
import { currentNote, type NoteView } from "@/lib/notes/store";
import { computeInsights, type Insights } from "@/lib/insights";

// Documents in, saved and reconciled entries out. Storage and model calls live
// here; every business decision is made by src/lib/reconcile.

/** Folders imported by the batch import, in this order; files sorted by name within each. */
export const FIXTURE_FOLDERS = ["task/invoices/images", "fixtures/invoices", "fixtures/simulated-failure"];

export type EntryView = {
  id: number;
  file_name: string;
  file_path: string;
  sha256: string;
  media_type: string | null;
  source: ExtractionSource;
  model: string | null;
  prompt_version: string | null;
  /** The fields reconciled now: the extraction with any reviewer corrections applied. */
  fields: Extraction;
  /** The original extraction, unchanged by corrections. */
  extracted: Extraction;
  /** Fields whose current value differs from the original extraction. */
  corrected_fields: CorrectableField[];
  /** Corrections and reviews, oldest first. */
  history: HistoryItem[];
  status: Status;
  result: ReconciliationResult;
  review_state: "pending" | "reviewed";
  review_note: string | null;
  /** AI draft note for the current findings (discrepant and unresolved only); null if none yet. */
  note: NoteView | null;
  created_at: string;
  updated_at: string;
};

const now = () => new Date().toISOString();

export type IngestOptions = {
  mode?: ModelMode;
  /**
   * Identifies the submission. The same key again reprocesses that entry
   * (re-running the batch import). Default: a new upload, so a new entry, even
   * when the bytes match an earlier file; the engine then decides duplicates
   * by supplier + invoice number (domain.md rule 4).
   */
  submissionKey?: string;
};

/** Store one document, extract it, save the entry and reconcile everything stored. */
export async function ingestFile(
  bytes: Uint8Array,
  originalName: string,
  { mode, submissionKey = `upload:${randomUUID()}` }: IngestOptions = {},
): Promise<EntryView> {
  const db = getDb();
  const sha = sha256(bytes);
  const mediaType = detectMediaType(bytes);
  const relPath = path.join("files", `${sha}.${mediaType ? EXTENSIONS[mediaType] : "bin"}`);
  const absPath = path.join(dataDir(), relPath);
  if (!existsSync(absPath)) writeFileSync(absPath, bytes);

  db.prepare(
    `INSERT INTO documents (sha256, file_path, original_name, media_type, created_at)
     VALUES (?, ?, ?, ?, ?) ON CONFLICT(sha256) DO NOTHING`,
  ).run(sha, relPath, originalName, mediaType, now());
  const document = db.prepare("SELECT id FROM documents WHERE sha256 = ?").get(sha) as { id: number };

  const outcome = await extractDocument(bytes, sha, originalName, mode);
  const failedReason = "failed" in outcome.extraction ? outcome.extraction.reason : null;

  const entryId = db.transaction(() => {
    // Reprocessing a submission keeps the reviewer's corrections: they are
    // laid over the new extraction again (README Ambiguity 8).
    const existing = db.prepare("SELECT id FROM entries WHERE submission_key = ?").get(submissionKey) as
      | { id: number }
      | undefined;
    const corrections: FieldCorrection[] = existing
      ? listHistory(existing.id).map((h) => ({ field: h.field, new_value: h.new_value as FieldCorrection["new_value"] }))
      : [];
    const currentFields = overlayCorrections(outcome.extraction, corrections);
    const extraction = db
      .prepare(
        `INSERT INTO extractions
           (document_id, source, model, prompt_version, raw_response, parsed_fields, error, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        document.id,
        outcome.source,
        outcome.model,
        outcome.prompt_version,
        outcome.raw_response,
        outcome.fields ? JSON.stringify(outcome.fields) : null,
        failedReason,
        now(),
      );
    // Same submission again: update its entry, don't add a new invoice.
    db.prepare(
      `INSERT INTO entries
         (submission_key, file_name, document_id, extraction_id, current_fields, status, result, created_at, updated_at)
       VALUES (@key, @name, @document_id, @extraction_id, @fields, 'pending', '{}', @now, @now)
       ON CONFLICT(submission_key) DO UPDATE SET
         document_id = excluded.document_id,
         extraction_id = excluded.extraction_id,
         current_fields = excluded.current_fields,
         updated_at = excluded.updated_at`,
    ).run({
      key: submissionKey,
      name: originalName,
      document_id: document.id,
      extraction_id: extraction.lastInsertRowid,
      fields: JSON.stringify(currentFields),
      now: now(),
    });
    const entry = db.prepare("SELECT id FROM entries WHERE submission_key = ?").get(submissionKey) as {
      id: number;
    };
    reconcileAll();
    return entry.id;
  })();

  return getEntry(entryId)!;
}

/**
 * Reconcile every stored entry in the order it was first stored, so the first
 * copy of a supplier + invoice number stays the original (README Ambiguity 2).
 */
export function reconcileAll(): void {
  const db = getDb();
  const rows = db.prepare("SELECT id, current_fields FROM entries ORDER BY id").all() as {
    id: number;
    current_fields: string;
  }[];
  const results = reconcileBatch(
    rows.map((row) => ({
      file_id: String(row.id),
      extraction: JSON.parse(row.current_fields) as Extraction,
    })),
    loadReferences(),
  );
  const update = db.prepare("UPDATE entries SET status = ?, result = ? WHERE id = ?");
  db.transaction(() => {
    results.forEach((result, i) => update.run(result.status, JSON.stringify(result), rows[i].id));
  })();
}

export type ImportResult = { file: string; entry_id: number | null; error: string | null };

/** Batch import of the fixture folders. One bad file never stops the batch. */
export async function importFixtures(root = process.cwd(), mode?: ModelMode): Promise<ImportResult[]> {
  const out: ImportResult[] = [];
  for (const folder of FIXTURE_FOLDERS) {
    const dir = path.join(root, folder);
    if (!existsSync(dir)) continue;
    for (const name of readdirSync(dir).sort()) {
      const file = path.join(folder, name);
      try {
        const entry = await ingestFile(readFileSync(path.join(root, file)), file, {
          mode,
          submissionKey: `import:${file}`,
        });
        out.push({ file, entry_id: entry.id, error: null });
      } catch (error) {
        out.push({ file, entry_id: null, error: (error as Error).message });
      }
    }
  }
  return out;
}

type EntryRow = {
  id: number;
  file_name: string;
  file_path: string;
  sha256: string;
  media_type: string | null;
  source: ExtractionSource;
  model: string | null;
  prompt_version: string | null;
  parsed_fields: string | null;
  error: string | null;
  current_fields: string;
  status: Status;
  result: string;
  review_state: "pending" | "reviewed";
  review_note: string | null;
  created_at: string;
  updated_at: string;
};

const ENTRY_SELECT = `
  SELECT e.id, e.file_name, d.file_path, d.sha256, d.media_type,
         x.source, x.model, x.prompt_version, x.parsed_fields, x.error,
         e.current_fields, e.status, e.result, e.review_state, e.review_note,
         e.created_at, e.updated_at
  FROM entries e
  JOIN documents d ON d.id = e.document_id
  JOIN extractions x ON x.id = e.extraction_id`;

/** The extraction as first read, rebuilt from the saved model fields. */
const originalExtraction = (row: EntryRow): Extraction =>
  row.parsed_fields
    ? toExtraction(JSON.parse(row.parsed_fields) as InvoiceFields)
    : { failed: true, reason: row.error ?? "No fields extracted" };

const toView = (row: EntryRow): EntryView => {
  const fields = JSON.parse(row.current_fields) as Extraction;
  const extracted = originalExtraction(row);
  const result = JSON.parse(row.result) as ReconciliationResult;
  return {
  id: row.id,
  file_name: row.file_name,
  file_path: row.file_path,
  sha256: row.sha256,
  media_type: row.media_type,
  source: row.source,
  model: row.model,
  prompt_version: row.prompt_version,
  fields,
  extracted,
  corrected_fields: correctedFields(extracted, fields),
  history: listHistory(row.id),
  status: row.status,
  result,
  review_state: row.review_state,
  review_note: row.review_note,
  note: currentNote(row.id, fields, result),
  created_at: row.created_at,
  updated_at: row.updated_at,
  };
};

export function getEntry(id: number): EntryView | null {
  const row = getDb().prepare(`${ENTRY_SELECT} WHERE e.id = ?`).get(id) as EntryRow | undefined;
  return row ? toView(row) : null;
}

/** An entry's name in insights: its invoice number, or the file name when extraction failed. */
const displayName = (e: EntryView) => ("failed" in e.fields ? e.file_name : e.fields.invoice_number);

export function listEntries(): { entries: EntryView[]; summary: Summary; insights: Insights } {
  const rows = getDb().prepare(`${ENTRY_SELECT} ORDER BY e.id`).all() as EntryRow[];
  const entries = rows.map(toView);
  return {
    entries,
    summary: summarize(entries.map((e) => e.result)),
    insights: computeInsights(entries.map((e) => ({ result: e.result, name: displayName(e) }))),
  };
}
