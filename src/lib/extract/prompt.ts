// Extraction instruction sent with each invoice document. Bump PROMPT_VERSION
// whenever this text or the schema in schema.ts changes; it is saved with every
// response so replayed results can be traced to the prompt that produced them.
export const PROMPT_VERSION = "extract-v1";

export const EXTRACTION_PROMPT = `You are reading one supplier invoice for an accounts-payable check.

Copy these fields exactly as they are printed on the document:
- invoice_number: the invoice number (for example "INV-1")
- supplier_id: the supplier ID (for example "S1")
- po_id: the purchase order reference (for example "PO-1")
- sku: the item SKU
- quantity: the billed quantity, as a whole number
- unit_price: the unit price as printed, digits and decimal point only, no currency sign
- total: the invoice total as printed, digits and decimal point only, no currency sign

Rules:
- Transcribe; do not calculate, correct or reformat values.
- If a field is not printed, is blank, or is shown as missing, return null for it.
- Never guess or infer a value from other fields or from what an invoice usually contains.`;
