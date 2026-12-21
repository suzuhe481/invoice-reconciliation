# AI corrections

A log of mistakes the AI made during this exercise that the developer caught and corrected. The submission's LLM usage note quotes at least one entry.

Each entry records:

- **Asked:** what the instruction was.
- **What went wrong:** what the AI produced.
- **How it was found:** review, a failing test, CI, a manual check.
- **Fix:** what changed, and any rule added to prevent it again.

---

## 1. Ticket 4: identical files treated as the same invoice

- **Asked:** plan ticket 4 (storage, extraction and replay), following PLAN.md §9 #3: "Reprocessing the same file: treated as reprocessing the existing entry, not a new invoice."
- **What went wrong:** Claude's approved design keyed each entry by the file's sha256. The seed's `duplicate.png` is byte-for-byte identical to `clean.png`, so the duplicate invoice would have been folded into `clean`'s entry and never flagged. That breaks demonstration check 3 and `domain.md` rule 4 (duplicates are identified by supplier ID + invoice number, not by file bytes). Claude didn't hash the seed images while planning.
- **How it was found:** the first live capture run listed only six saved responses for seven real documents. Hashing the seed images showed the two identical files.
- **Fix:** entries are keyed by submission (`import:<path>` or `upload:<uuid>`). Identical bytes still share one stored file and one saved response. The engine decides duplicates. The developer chose this option. It is recorded as README Ambiguity 6. `tests/ingest.test.ts` checks the duplicate against the answer key. Lesson: check assumptions about fixture data against the files themselves (hash, open, read) before designing around them.
