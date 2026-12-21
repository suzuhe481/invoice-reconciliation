import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import path from "node:path";

// SQLite storage under DATA_DIR (default ./data, git-ignored; `pnpm reset`
// deletes it). Tables are created on first open.

const SCHEMA = `
CREATE TABLE IF NOT EXISTS documents (
  -- One row per distinct file (by sha256); several entries can share it.
  id INTEGER PRIMARY KEY,
  sha256 TEXT NOT NULL UNIQUE,
  file_path TEXT NOT NULL,
  original_name TEXT NOT NULL,
  media_type TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS extractions (
  id INTEGER PRIMARY KEY,
  document_id INTEGER NOT NULL REFERENCES documents(id),
  -- NULL: the model was never asked (unreadable file).
  source TEXT CHECK (source IN ('live', 'replayed', 'simulated failure')),
  model TEXT,
  prompt_version TEXT,
  raw_response TEXT,
  parsed_fields TEXT,
  error TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS entries (
  id INTEGER PRIMARY KEY,
  -- One entry per submission: "import:<fixture path>" or "upload:<uuid>".
  -- Not per file hash: the seed's duplicate.png is byte-identical to clean.png
  -- and must still become its own (duplicate) entry.
  submission_key TEXT NOT NULL UNIQUE,
  file_name TEXT NOT NULL,
  document_id INTEGER NOT NULL REFERENCES documents(id),
  extraction_id INTEGER NOT NULL REFERENCES extractions(id),
  current_fields TEXT NOT NULL,
  status TEXT NOT NULL,
  result TEXT NOT NULL,
  review_state TEXT NOT NULL DEFAULT 'pending' CHECK (review_state IN ('pending', 'reviewed')),
  review_note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS corrections (
  id INTEGER PRIMARY KEY,
  entry_id INTEGER NOT NULL REFERENCES entries(id),
  field TEXT NOT NULL,
  old_value TEXT,
  new_value TEXT,
  note TEXT,
  status_before TEXT,
  status_after TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS notes (
  -- AI-drafted discrepancy notes. One row per attempt; a note belongs to the
  -- exact findings it was drafted from (input_hash), so a stale note is never shown.
  id INTEGER PRIMARY KEY,
  entry_id INTEGER NOT NULL REFERENCES entries(id),
  input_hash TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('live', 'replayed', 'simulated failure')),
  model TEXT,
  prompt_version TEXT,
  text TEXT,
  error TEXT,
  created_at TEXT NOT NULL
);
`;

export const dataDir = (): string => path.resolve(process.env.DATA_DIR ?? "data");
export const filesDir = (): string => path.join(dataDir(), "files");

let db: Database.Database | null = null;

export function getDb(): Database.Database {
  if (db) return db;
  mkdirSync(filesDir(), { recursive: true });
  db = new Database(path.join(dataDir(), "app.db"));
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.exec(SCHEMA);
  return db;
}

/** Close the connection (tests use it to simulate a restart). */
export function closeDb(): void {
  db?.close();
  db = null;
}
