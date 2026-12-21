// Code checks on a drafted note before it is shown. A note that fails is
// stored as a note failure; it never changes the entry's status.

/** Record-ID-like tokens: invoice, PO, receipt and supplier IDs. */
const ID_PATTERN = /\b(?:INV-\d+|PO-\d+|RC-\d+|S\d+)\b/g;

/** Words that would treat a discrepancy as wrongdoing (issue #7 edge cases). */
const BLAME_PATTERN = /\b(fraud\w*|wrongdoing|intentional\w*|deliberate\w*|scam\w*|dishonest\w*|cheat\w*)\b/i;

export type NoteCheck = { ok: true; text: string } | { ok: false; error: string };

export function checkNote(raw: string | null, allowed: ReadonlySet<string>): NoteCheck {
  const text = raw?.trim() ?? "";
  if (!text) return { ok: false, error: "Invalid note: empty" };
  const unknown = [...new Set(text.match(ID_PATTERN) ?? [])].filter((id) => !allowed.has(id));
  if (unknown.length > 0) {
    return { ok: false, error: `Invalid note: cites IDs not in the findings (${unknown.join(", ")})` };
  }
  const blame = text.match(BLAME_PATTERN);
  if (blame) return { ok: false, error: `Invalid note: blaming language ("${blame[0]}")` };
  return { ok: true, text };
}
