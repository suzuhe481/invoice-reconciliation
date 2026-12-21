// Live only: compare candidate models on the fixture invoices.
// Usage: pnpm compare-models   (reads MODEL_API_KEY from .env.local)
//
// Each model reads every fixture document once with the app's real prompt and
// schema. Its fields are compared with fixtures/extracted-invoices.json, which
// was transcribed by hand from the documents (not model output, not seed.json).
// Raw results go to fixtures/model-comparison.json; nothing is saved for replay.
import { readFileSync, writeFileSync } from "node:fs";
import { detectMediaType } from "@/lib/extract/document";
import { callModel } from "@/lib/extract/live";
import { InvoiceFields, toExtraction } from "@/lib/extract/schema";
import { isFailure } from "@/lib/reconcile";
import type { ExtractedInvoice } from "@/lib/reconcile";

const MODELS = [
  { id: "claude-haiku-5-5", inputPerM: 0.1, outputPerM: 0.5 },
  { id: "claude-sonnet-5-5", inputPerM: 2, outputPerM: 10 },
];
const FIELDS = ["invoice_number", "supplier_id", "po_id", "sku", "quantity", "unit_cents", "total_cents"] as const;

type Truth = { file_id: string; file: string; extracted: ExtractedInvoice };
const truth = (JSON.parse(readFileSync("fixtures/extracted-invoices.json", "utf8")) as { invoices: Truth[] })
  .invoices;

type Usage = { input_tokens: number; output_tokens: number };

async function main() {
  if (!process.env.MODEL_API_KEY) throw new Error("MODEL_API_KEY is not set (put it in .env.local)");
  const results = [];
  for (const model of MODELS) {
    for (const inv of truth) {
      const bytes = readFileSync(inv.file);
      const started = Date.now();
      const call = await callModel(bytes, detectMediaType(bytes)!, inv.file, model.id);
      const ms = Date.now() - started;
      if (!call.ok) {
        results.push({ model: model.id, file: inv.file, ms, error: call.error, wrong: [...FIELDS] });
        continue;
      }
      const parsed = InvoiceFields.safeParse(JSON.parse(call.saved.raw_response ?? "null"));
      const extraction = parsed.success ? toExtraction(parsed.data) : null;
      const wrong = FIELDS.filter(
        (f) => !extraction || isFailure(extraction) || extraction[f] !== inv.extracted[f],
      );
      results.push({
        model: model.id,
        file: inv.file,
        ms,
        usage: call.saved.usage as Usage,
        raw_response: call.saved.raw_response,
        wrong,
      });
    }
  }
  writeFileSync(
    "fixtures/model-comparison.json",
    JSON.stringify({ created_at: new Date().toISOString(), fields: FIELDS, results }, null, 2) + "\n",
  );

  console.log("| Model | Fields correct | Invoices fully correct | Avg latency | Input tokens | Output tokens | Cost |");
  console.log("|---|---|---|---|---|---|---|");
  for (const model of MODELS) {
    const rows = results.filter((r) => r.model === model.id);
    const correct = rows.reduce((n, r) => n + FIELDS.length - r.wrong.length, 0);
    const perfect = rows.filter((r) => r.wrong.length === 0).length;
    const input = rows.reduce((n, r) => n + (r.usage?.input_tokens ?? 0), 0);
    const output = rows.reduce((n, r) => n + (r.usage?.output_tokens ?? 0), 0);
    const cost = (input * model.inputPerM + output * model.outputPerM) / 1e6;
    const avg = Math.round(rows.reduce((n, r) => n + r.ms, 0) / rows.length);
    console.log(
      `| ${model.id} | ${correct}/${rows.length * FIELDS.length} | ${perfect}/${rows.length} | ${avg} ms | ${input} | ${output} | $${cost.toFixed(5)} |`,
    );
  }
  for (const r of results.filter((r) => r.wrong.length > 0)) {
    console.log(`  ${r.model} ${r.file}: wrong ${r.wrong.join(", ")}${"error" in r ? ` (${r.error})` : ""}`);
  }
}

main().catch((error) => {
  console.error((error as Error).message);
  process.exit(1);
});
