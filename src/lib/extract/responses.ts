import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

// Saved model responses, one file per input and task:
// fixtures/model-responses/<sha256>.<task>.json, where the hash is the
// document's bytes (extract) or the note input (note). Live mode writes them;
// replay mode reads them, so the app runs without an API key.

export type ResponseTask = "extract" | "note";

export type SavedResponse = {
  task: ResponseTask;
  model: string | null;
  prompt_version: string | null;
  created_at: string;
  /** The file name the response was captured from (for people reading the folder). */
  source_file: string;
  stop_reason?: string | null;
  usage?: unknown;
  /** The model's text output, exactly as returned. */
  raw_response: string | null;
  /** The fields as parsed at capture time (informational; replay parses raw_response again). */
  parsed?: unknown;
  /** Hand-written fixture standing in for a failed model call. */
  simulated?: boolean;
  error?: string;
  note?: string;
};

export const responsesDir = (): string =>
  path.resolve(process.env.MODEL_RESPONSES_DIR ?? path.join("fixtures", "model-responses"));

export const responsePath = (sha: string, task: ResponseTask = "extract"): string =>
  path.join(responsesDir(), `${sha}.${task}.json`);

export function readSavedResponse(sha: string, task: ResponseTask = "extract"): SavedResponse | null {
  const file = responsePath(sha, task);
  if (!existsSync(file)) return null;
  return JSON.parse(readFileSync(file, "utf8")) as SavedResponse;
}

export function writeSavedResponse(sha: string, saved: SavedResponse): void {
  mkdirSync(responsesDir(), { recursive: true });
  writeFileSync(responsePath(sha, saved.task), JSON.stringify(saved, null, 2) + "\n");
}
