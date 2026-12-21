// Discrepancy-note instruction. The model gets only the verified findings and
// record IDs as JSON (never the invoice image) and drafts a short note for a
// reviewer. Bump NOTE_PROMPT_VERSION whenever this text changes: it is part of
// the replay key (src/lib/notes/input.ts inputHash) and saved with each note.
export const NOTE_PROMPT_VERSION = "note-v1";

export const NOTE_PROMPT = `You are drafting a short note for an accounts-payable reviewer about one supplier invoice.
The invoice has already been checked by code. The JSON below holds the verified results of that check.

Write 2 to 4 plain sentences:
- Cite the invoice number and supplier, and the purchase order and receipt IDs given. If matched_po is null, say that no purchase order was matched and why, using the findings.
- Describe each finding using only the facts and amounts in the JSON. Copy amounts exactly as written; do not calculate, round or estimate any new number.
- A positive difference means the invoice billed more than expected. State it neutrally. Do not suggest wrongdoing, fraud, intent, blame or error by anyone.
- If counts_toward_recoverable_total is false, do not describe any amount as recoverable or owed back.
- An unresolved invoice has no expected amount; do not invent one, and do not guess which purchase order it belongs to.
- Do not add facts, IDs, dates, causes or recommendations that are not in the JSON.

Reply with the note text only: no heading, no list, no markdown.

Verified results:
`;
