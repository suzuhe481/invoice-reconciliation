import Anthropic from "@anthropic-ai/sdk";
import type { SavedResponse } from "@/lib/extract/responses";
import { canonicalJson, type NoteInput } from "./input";
import { NOTE_PROMPT, NOTE_PROMPT_VERSION } from "./prompt";

// The live note call. Server only: the key comes from MODEL_API_KEY and is
// passed explicitly (ANTHROPIC_API_KEY is never used). Text only, no image.

export const NOTE_MAX_TOKENS = 2048;
export const NOTE_EFFORT = "low" as const;

export type LiveNoteCall = { ok: true; saved: SavedResponse } | { ok: false; error: string };

/** The full user message for one note: the instruction, then the input as JSON. */
export const noteMessage = (input: NoteInput): string => `${NOTE_PROMPT}${canonicalJson(input)}`;

/** Call the model once. Returns the response to save, or an error message; never throws. */
export async function callNoteModel(input: NoteInput, model: string): Promise<LiveNoteCall> {
  const apiKey = process.env.MODEL_API_KEY;
  if (!apiKey) return { ok: false, error: "AI unavailable: MODEL_API_KEY is not set" };

  const client = new Anthropic({ apiKey });
  try {
    const response = await client.messages.create({
      model,
      max_tokens: NOTE_MAX_TOKENS,
      output_config: { effort: NOTE_EFFORT },
      messages: [{ role: "user", content: noteMessage(input) }],
    });
    const raw = response.content
      .filter((block): block is Anthropic.TextBlock => block.type === "text")
      .map((block) => block.text)
      .join("");
    return {
      ok: true,
      saved: {
        task: "note",
        model: response.model,
        prompt_version: NOTE_PROMPT_VERSION,
        created_at: new Date().toISOString(),
        source_file: `note for ${input.invoice_number} (${input.status})`,
        stop_reason: response.stop_reason,
        usage: response.usage,
        raw_response: raw,
        parsed: input,
      },
    };
  } catch (error) {
    if (error instanceof Anthropic.APIConnectionError) {
      return { ok: false, error: `AI unavailable: ${error.message}` };
    }
    if (error instanceof Anthropic.APIError) {
      return { ok: false, error: `AI error ${error.status ?? ""}: ${error.message}`.trim() };
    }
    return { ok: false, error: `Note error: ${(error as Error).message}` };
  }
}
