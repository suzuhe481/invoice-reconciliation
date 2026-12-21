import { modelId, modelMode, type ModelMode } from "@/lib/extract";
import { readSavedResponse, writeSavedResponse, type SavedResponse } from "@/lib/extract/responses";
import { allowedIds, inputHash, type NoteInput } from "./input";
import { callNoteModel } from "./live";
import { checkNote } from "./validate";

/** Where a note came from, labelled like extractions. */
export type NoteSource = "live" | "replayed" | "simulated failure";

export type NoteOutcome = {
  input_hash: string;
  source: NoteSource;
  model: string | null;
  prompt_version: string | null;
  /** The checked note text, or null when drafting failed. */
  text: string | null;
  error: string | null;
};

function fromSaved(hash: string, input: NoteInput, saved: SavedResponse, source: "live" | "replayed"): NoteOutcome {
  const base = { input_hash: hash, source, model: saved.model, prompt_version: saved.prompt_version };
  if (saved.stop_reason === "refusal") return { ...base, text: null, error: "Invalid note: refused" };
  if (saved.stop_reason === "max_tokens") return { ...base, text: null, error: "Invalid note: cut off" };
  const check = checkNote(saved.raw_response, allowedIds(input));
  return check.ok ? { ...base, text: check.text, error: null } : { ...base, text: null, error: check.error };
}

/**
 * Draft the note for one flagged invoice, live or from a saved response keyed
 * by the input hash. Never throws: every problem becomes a note with an error.
 */
export async function draftNote(input: NoteInput, mode: ModelMode = modelMode()): Promise<NoteOutcome> {
  const hash = inputHash(input);
  const failure = (source: NoteSource, error: string, saved?: SavedResponse | null): NoteOutcome => ({
    input_hash: hash,
    source,
    model: saved?.model ?? null,
    prompt_version: saved?.prompt_version ?? null,
    text: null,
    error,
  });
  try {
    const saved = readSavedResponse(hash, "note");
    if (saved?.simulated) return failure("simulated failure", saved.error ?? "Simulated failure", saved);
    if (mode === "replay") {
      if (!saved) return failure("replayed", "No saved note for these findings (replay mode)");
      return fromSaved(hash, input, saved, "replayed");
    }
    const call = await callNoteModel(input, modelId());
    if (!call.ok) return failure("live", call.error);
    writeSavedResponse(hash, call.saved);
    return fromSaved(hash, input, call.saved, "live");
  } catch (error) {
    return failure(mode === "live" ? "live" : "replayed", `Note error: ${(error as Error).message}`);
  }
}
