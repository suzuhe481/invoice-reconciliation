import { readFileSync } from "node:fs";
import path from "node:path";
import type { References } from "@/lib/reconcile/types";

// The business's own reference tables: seed POs and receipts plus the added
// ones. Only purchase_orders and receipts are read; never seed.json's answers.
export const REFERENCE_FILE = path.join(process.cwd(), "fixtures", "reference-data.json");

export function loadReferences(): References {
  const data = JSON.parse(readFileSync(REFERENCE_FILE, "utf8")) as References;
  return { purchase_orders: data.purchase_orders, receipts: data.receipts };
}
