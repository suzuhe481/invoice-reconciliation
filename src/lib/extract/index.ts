import { detectMediaType } from "./document";
import { callModel, DEFAULT_MODEL } from "./live";
import { readSavedResponse, writeSavedResponse, type SavedResponse } from "./responses";
import { InvoiceFields, toExtraction } from "./schema";
import type { Extraction } from "@/lib/reconcile/types";

export { PROMPT_VERSION } from "./prompt";

export type ModelMode = "live" | "replay";
/** Where an extraction came from. null: the model was never asked (unreadable file). */
export type ExtractionSource = "live" | "replayed" | "simulated failure" | null;

export type ExtractionOutcome = {
  extraction: Extraction;
  source: ExtractionSource;
  model: string | null;
  prompt_version: string | null;
  raw_response: string | null;
  /** The schema-valid fields before conversion to cents, when there were any. */
  fields: InvoiceFields | null;
};

export const modelMode = (): ModelMode => (process.env.MODEL_MODE === "live" ? "live" : "replay");
export const modelId = (): string => process.env.MODEL_ID || DEFAULT_MODEL;

const failure = (
  reason: string,
  source: ExtractionSource,
  saved?: SavedResponse | null,
): ExtractionOutcome => ({
  extraction: { failed: true, reason },
  source,
  model: saved?.model ?? null,
  prompt_version: saved?.prompt_version ?? null,
  raw_response: saved?.raw_response ?? null,
  fields: null,
});

/** Validate a saved model response with the same schema used live. */
function fromSaved(saved: SavedResponse, source: "live" | "replayed"): ExtractionOutcome {
  if (saved.stop_reason === "refusal") return failure("Invalid model output: refused", source, saved);
  let json: unknown;
  try {
    json = JSON.parse(saved.raw_response ?? "");
  } catch {
    return failure("Invalid model output: not JSON", source, saved);
  }
  const parsed = InvoiceFields.safeParse(json);
  if (!parsed.success) {
    return failure(`Invalid model output: ${parsed.error.issues[0]?.message ?? "schema"}`, source, saved);
  }
  return {
    extraction: toExtraction(parsed.data),
    source,
    model: saved.model,
    prompt_version: saved.prompt_version,
    raw_response: saved.raw_response,
    fields: parsed.data,
  };
}

/**
 * Read one invoice document into fields, live or from a saved response.
 * Never throws: every problem becomes a failed extraction with a reason, so a
 * batch always continues.
 */
export async function extractDocument(
  bytes: Uint8Array,
  sha: string,
  sourceFile: string,
  mode: ModelMode = modelMode(),
): Promise<ExtractionOutcome> {
  try {
    const mediaType = detectMediaType(bytes);
    if (!mediaType) return failure("Unreadable file: not a PNG, JPEG or PDF", null);

    const saved = readSavedResponse(sha);
    // A hand-written simulated failure applies in both modes.
    if (saved?.simulated) {
      return failure(saved.error ?? "Simulated failure", "simulated failure", saved);
    }

    if (mode === "replay") {
      if (!saved) return failure("No saved response for this file (replay mode)", "replayed");
      return fromSaved(saved, "replayed");
    }

    const call = await callModel(bytes, mediaType, sourceFile, modelId());
    if (!call.ok) return failure(call.error, "live");
    writeSavedResponse(sha, call.saved);
    return fromSaved(call.saved, "live");
  } catch (error) {
    return failure(`Extraction error: ${(error as Error).message}`, mode === "live" ? "live" : "replayed");
  }
}
