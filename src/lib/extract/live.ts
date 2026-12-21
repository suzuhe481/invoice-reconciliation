import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { MediaType } from "./document";
import { EXTRACTION_PROMPT, PROMPT_VERSION } from "./prompt";
import { InvoiceFields } from "./schema";
import type { SavedResponse } from "./responses";

// The only place the model is called. Server only: the key comes from
// MODEL_API_KEY and is passed explicitly (ANTHROPIC_API_KEY is never used).

export const DEFAULT_MODEL = "claude-haiku-5-5";
export const MAX_TOKENS = 4096;
export const EFFORT = "low" as const;

export type LiveCall =
  | { ok: true; saved: SavedResponse }
  | { ok: false; error: string };

function contentBlock(bytes: Uint8Array, mediaType: MediaType): Anthropic.ContentBlockParam {
  const data = Buffer.from(bytes).toString("base64");
  if (mediaType === "application/pdf") {
    return { type: "document", source: { type: "base64", media_type: mediaType, data } };
  }
  return { type: "image", source: { type: "base64", media_type: mediaType, data } };
}

/** Call the model once. Returns the response to save, or an error message; never throws. */
export async function callModel(
  bytes: Uint8Array,
  mediaType: MediaType,
  sourceFile: string,
  model: string,
): Promise<LiveCall> {
  const apiKey = process.env.MODEL_API_KEY;
  if (!apiKey) return { ok: false, error: "AI unavailable: MODEL_API_KEY is not set" };

  const client = new Anthropic({ apiKey });
  try {
    const response = await client.messages.parse({
      model,
      max_tokens: MAX_TOKENS,
      output_config: { effort: EFFORT, format: zodOutputFormat(InvoiceFields) },
      messages: [
        {
          role: "user",
          content: [contentBlock(bytes, mediaType), { type: "text", text: EXTRACTION_PROMPT }],
        },
      ],
    });
    const raw = response.content
      .filter((block): block is Anthropic.TextBlock => block.type === "text")
      .map((block) => block.text)
      .join("");
    return {
      ok: true,
      saved: {
        task: "extract",
        model: response.model,
        prompt_version: PROMPT_VERSION,
        created_at: new Date().toISOString(),
        source_file: sourceFile,
        stop_reason: response.stop_reason,
        usage: response.usage,
        raw_response: raw,
        parsed: response.parsed_output ?? null,
      },
    };
  } catch (error) {
    if (error instanceof Anthropic.APIConnectionError) {
      return { ok: false, error: `AI unavailable: ${error.message}` };
    }
    if (error instanceof Anthropic.APIError) {
      return { ok: false, error: `AI error ${error.status ?? ""}: ${error.message}`.trim() };
    }
    // messages.parse throws when the output doesn't match the schema.
    return { ok: false, error: `Invalid model output: ${(error as Error).message}` };
  }
}
