"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import type { EntryView } from "@/lib/ingest";
import type { Finding, References, Status, Summary } from "@/lib/reconcile";
import type { HistoryItem } from "@/lib/corrections/history";
import type { Insights } from "@/lib/insights";
import { CORRECTABLE_FIELDS, type CorrectableField } from "@/lib/corrections/fields";
import { isFailure, STATUSES } from "@/lib/reconcile";
import {
  calculationSteps,
  editText,
  FIELD_LABELS,
  FILTERS,
  formatFieldValue,
  filterEntries,
  matchedRecords,
  money,
  moneyOrDash,
  sourceLabel,
  STATUS_META,
  tooltipFor,
  type Filter,
} from "@/lib/queue/view";

// Review queue (PLAN.md section 5). Shows what the API returns; every status,
// amount and finding comes from the reconciliation engine on the server.

type QueueData = { entries: EntryView[]; summary: Summary; insights: Insights; references: References };

async function fetchQueue(): Promise<QueueData> {
  const res = await fetch("/api/entries", { cache: "no-store" });
  if (!res.ok) throw new Error(`Could not load entries (${res.status})`);
  return (await res.json()) as QueueData;
}

export function ReviewQueue() {
  const [data, setData] = useState<QueueData | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [expanded, setExpanded] = useState<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetchQueue().then(setData, (e: Error) => setError(e.message));
  }, []);

  async function run(label: string, action: () => Promise<Response>) {
    setBusy(label);
    setError(null);
    try {
      const res = await action();
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? `${label} failed (${res.status})`);
      }
      setData(await fetchQueue());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const importInvoices = () => run("Importing", () => fetch("/api/import", { method: "POST" }));

  function uploadInvoice(file: File) {
    const form = new FormData();
    form.append("file", file);
    return run("Uploading", () => fetch("/api/upload", { method: "POST", body: form }));
  }

  const rows = data ? filterEntries(data.entries, filter) : [];

  /** Reload after a correction or review; the server reran reconciliation. */
  const refresh = async () => setData(await fetchQueue());

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-6 py-10">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Invoice review queue</h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Status, amounts and findings are calculated in code. The AI only reads the invoice fields and drafts
            notes from the verified findings.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={importInvoices}
            disabled={busy !== null}
            className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
          >
            Import invoices
          </button>
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            disabled={busy !== null}
            className="rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
          >
            Upload invoice
          </button>
          <input
            ref={fileInput}
            type="file"
            accept="image/png,image/jpeg,application/pdf"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void uploadInvoice(file);
            }}
          />
        </div>
      </header>

      {busy && <p className="text-sm text-zinc-600 dark:text-zinc-400">{busy}…</p>}
      {error && (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-200">
          {error}
        </p>
      )}

      {data && <SummaryBar summary={data.summary} />}
      {data && data.entries.length > 0 && <InsightsPanel insights={data.insights} />}

      {data && (
        <nav aria-label="Filter by status" className="flex flex-wrap gap-2">
          {FILTERS.map((f) => {
            const count = f === "all" ? data.entries.length : data.summary.counts[f];
            const active = filter === f;
            return (
              <button
                key={f}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(f)}
                className={`rounded-full border px-3 py-1 text-sm ${
                  active
                    ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
                    : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
                }`}
              >
                {f === "all" ? "All" : STATUS_META[f].label} <span className="tabular-nums opacity-70">{count}</span>
              </button>
            );
          })}
        </nav>
      )}

      {!data && !error && <p className="text-sm text-zinc-500">Loading…</p>}
      {data && data.entries.length === 0 && (
        <p className="rounded-md border border-dashed border-zinc-300 p-8 text-center text-sm text-zinc-500 dark:border-zinc-700">
          No invoices yet. Use “Import invoices” to process the fixture folders, or upload one invoice.
        </p>
      )}

      {data && data.entries.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
          <table className="w-full text-left text-sm">
            <thead className="bg-zinc-50 text-xs uppercase tracking-wide text-zinc-500 dark:bg-zinc-900">
              <tr>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Invoice</th>
                <th className="px-3 py-2">Supplier</th>
                <th className="px-3 py-2">PO</th>
                <th className="px-3 py-2 text-right">Billed</th>
                <th className="px-3 py-2 text-right">Expected</th>
                <th className="px-3 py-2 text-right">Difference</th>
                <th className="px-3 py-2">Source</th>
                <th className="px-3 py-2">Review</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((entry) => (
                <Fragment key={entry.id}>
                  <Row
                    entry={entry}
                    open={expanded === entry.id}
                    onToggle={() => setExpanded(expanded === entry.id ? null : entry.id)}
                  />
                  {expanded === entry.id && (
                    <tr className="border-t border-zinc-200 bg-zinc-50/60 dark:border-zinc-800 dark:bg-zinc-900/40">
                      <td colSpan={9} className="p-4">
                        <Details entry={entry} entries={data.entries} references={data.references} onChange={refresh} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-3 py-6 text-center text-zinc-500">
                    No invoices with this status.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}

function SummaryBar({ summary }: { summary: Summary }) {
  return (
    <section aria-label="Summary" className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
      {STATUSES.map((s) => (
        <Stat key={s} label={STATUS_META[s].label} value={String(summary.counts[s])} icon={<StatusIcon status={s} />} />
      ))}
      <Stat
        label="Recoverable"
        value={money(summary.recoverable_cents)}
        hint="Overcharges on discrepant invoices only"
      />
      <Stat
        label="Excluded"
        value={money(summary.excluded_cents)}
        hint="Billed on duplicate and unresolved invoices; not counted"
      />
    </section>
  );
}

/** Computed in code from the findings (src/lib/insights.ts); not AI. */
function InsightsPanel({ insights }: { insights: Insights }) {
  const { top, categories, tied_with, improvement } = insights;
  return (
    <section aria-label="Insights" className="rounded-lg border border-zinc-200 px-4 py-3 text-sm dark:border-zinc-800">
      <h2 className="mb-1 text-xs font-semibold uppercase tracking-wide text-zinc-500">Insights</h2>
      {!top ? (
        <p className="text-zinc-600 dark:text-zinc-400">No findings: every invoice matches its PO and receipt.</p>
      ) : (
        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <div>
            <p>
              Most common finding: <b>{top.label}</b> ({top.count} {top.count === 1 ? "invoice" : "invoices"}
              {tied_with.length > 0 && <>, tied with {tied_with.length} other {tied_with.length === 1 ? "type" : "types"}</>}
              ).
            </p>
            <ul className="mt-1 space-y-0.5 text-xs text-zinc-600 dark:text-zinc-400">
              {categories.map((c) => (
                <li key={c.category}>
                  <span className="tabular-nums">{c.count}</span> · {c.label}: {c.invoices.join(", ")}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="text-xs font-medium text-zinc-500">Suggested process improvement</p>
            <p>{improvement}</p>
          </div>
        </div>
      )}
    </section>
  );
}

function Stat({ label, value, hint, icon }: { label: string; value: string; hint?: string; icon?: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-zinc-200 px-3 py-2 dark:border-zinc-800" title={hint}>
      <div className="flex items-center gap-1.5 text-xs text-zinc-500">
        {icon}
        {label}
      </div>
      <div className="text-lg font-semibold tabular-nums">{value}</div>
      {hint && <div className="text-[11px] leading-tight text-zinc-500">{hint}</div>}
    </div>
  );
}

function StatusIcon({ status, tooltip }: { status: Status; tooltip?: string }) {
  const meta = STATUS_META[status];
  return (
    <span
      title={tooltip ?? meta.label}
      aria-label={`${meta.label}${tooltip ? `: ${tooltip}` : ""}`}
      className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${meta.tone}`}
    >
      {meta.icon}
    </span>
  );
}

function Row({ entry, open, onToggle }: { entry: EntryView; open: boolean; onToggle: () => void }) {
  const { result, fields } = entry;
  const f = isFailure(fields) ? null : fields;
  const tooltip = tooltipFor(result);
  return (
    <tr
      tabIndex={0}
      aria-expanded={open}
      onClick={onToggle}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onToggle();
        }
      }}
      className="cursor-pointer border-t border-zinc-200 hover:bg-zinc-50 focus:bg-zinc-50 focus:outline-none dark:border-zinc-800 dark:hover:bg-zinc-900 dark:focus:bg-zinc-900"
    >
      <td className="px-3 py-2">
        <span className="inline-flex items-center gap-2">
          <StatusIcon status={entry.status} tooltip={tooltip} />
          <span className="text-xs text-zinc-600 dark:text-zinc-400">{tooltip}</span>
        </span>
      </td>
      <td className="px-3 py-2 font-medium">{f?.invoice_number ?? <span className="text-zinc-400">–</span>}</td>
      <td className="px-3 py-2">{f?.supplier_id ?? "–"}</td>
      <td className="px-3 py-2">{f ? (f.po_id ?? <span className="text-amber-700 dark:text-amber-300">none</span>) : "–"}</td>
      <td className="px-3 py-2 text-right tabular-nums">{moneyOrDash(result.billed_cents)}</td>
      <td className="px-3 py-2 text-right tabular-nums">{moneyOrDash(result.expected_cents)}</td>
      <td
        className={`px-3 py-2 text-right tabular-nums ${
          (result.difference_cents ?? 0) !== 0 ? "font-medium text-red-700 dark:text-red-300" : ""
        }`}
      >
        {moneyOrDash(result.difference_cents, true)}
      </td>
      <td className="px-3 py-2">
        <SourceBadge source={entry.source} />
      </td>
      <td className="px-3 py-2 text-zinc-600 dark:text-zinc-400">{entry.review_state}</td>
    </tr>
  );
}

function SourceBadge({ source }: { source: EntryView["source"] }) {
  const tone =
    source === "live"
      ? "bg-blue-100 text-blue-800 dark:bg-blue-900/60 dark:text-blue-200"
      : source === "replayed"
        ? "bg-violet-100 text-violet-800 dark:bg-violet-900/60 dark:text-violet-200"
        : "bg-zinc-200 text-zinc-700 dark:bg-zinc-700 dark:text-zinc-200";
  return <span className={`rounded px-1.5 py-0.5 text-xs ${tone}`}>{sourceLabel(source)}</span>;
}

function Details({
  entry,
  entries,
  references,
  onChange,
}: {
  entry: EntryView;
  entries: EntryView[];
  references: References;
  onChange: () => Promise<void>;
}) {
  const { result, fields } = entry;
  const { po, receipts } = matchedRecords(result, references);
  const steps = calculationSteps(entry, references);
  const original = result.duplicate_of ? entries.find((e) => String(e.id) === result.duplicate_of) : undefined;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <Section title="Invoice document">
        <p className="mb-2 text-xs text-zinc-500">{entry.file_name}</p>
        <Preview entry={entry} />
      </Section>

      <div className="flex flex-col gap-5">
        <Section title="Extracted fields">
          {isFailure(fields) ? (
            <>
              <p className="text-red-700 dark:text-red-300">{fields.reason}</p>
              <p className="mt-1 text-xs text-zinc-500">Rerun the extraction; there are no fields to correct.</p>
            </>
          ) : (
            <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1">
              {CORRECTABLE_FIELDS.map((field) => (
                <EditableField key={`${entry.id}-${field}`} entry={entry} field={field} onChange={onChange} />
              ))}
            </dl>
          )}
          <p className="mt-2 text-xs text-zinc-500">
            Source: <SourceBadge source={entry.source} />
            {entry.model && <> · {entry.model}</>}
            {entry.prompt_version && <> · prompt {entry.prompt_version}</>}
          </p>
        </Section>

        <Section title="Matched records">
          {po ? (
            <ul className="space-y-1">
              <li>
                <b>{po.po_id}</b> · supplier {po.supplier_id} · {po.sku} · {po.quantity} ordered at {money(po.unit_cents)}
              </li>
              {receipts.length > 0 ? (
                receipts.map((r) => (
                  <li key={r.receipt_id}>
                    <b>{r.receipt_id}</b> · {r.po_id} · {r.sku} · {r.quantity} received
                  </li>
                ))
              ) : (
                <li className="text-zinc-500">No receipt recorded for {po.po_id}.</li>
              )}
            </ul>
          ) : (
            <p className="text-zinc-600 dark:text-zinc-400">
              No purchase order used: {result.findings[0]?.label ?? "not matched"}.
              {original && !isFailure(original.fields) && (
                <> Original: entry #{original.id} ({original.file_name}).</>
              )}
            </p>
          )}
        </Section>

        <Section title="Calculation">
          {steps.length > 0 ? (
            <ol className="list-decimal space-y-1 pl-5 font-mono text-xs">
              {steps.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
          ) : (
            <p className="text-zinc-500">No fields to calculate with.</p>
          )}
        </Section>

        <Section title={`Findings (${result.findings.length})`}>
          {result.findings.length === 0 ? (
            <p className="text-green-700 dark:text-green-300">Matches PO and receipt. No findings.</p>
          ) : (
            <ul className="space-y-1">
              {result.findings.map((finding, i) => (
                <li key={i}>
                  <code className="rounded bg-zinc-200 px-1 text-xs dark:bg-zinc-800">{finding.code}</code>{" "}
                  {finding.label}
                  <span className="text-zinc-500"> {findingDetail(finding)}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>

        {(entry.status === "discrepant" || entry.status === "unresolved") && (
          <Section title="Discrepancy note">
            <NotePanel note={entry.note} />
          </Section>
        )}

        <Section title="Review">
          <ReviewPanel entry={entry} onChange={onChange} />
        </Section>

        <Section title={`History (${entry.history.length})`}>
          <History items={entry.history} />
        </Section>
      </div>
    </div>
  );
}

/** The AI draft note for a flagged row. A failed note never changes the status. */
function NotePanel({ note }: { note: EntryView["note"] }) {
  if (!note) return <p className="text-zinc-500">No note drafted yet. Import or correct the entry to draft one.</p>;
  return (
    <div className="rounded-md border border-dashed border-zinc-300 p-3 dark:border-zinc-700">
      <p className="mb-1.5 flex flex-wrap items-center gap-1.5 text-xs text-zinc-500">
        <span className="rounded bg-amber-100 px-1.5 py-0.5 font-medium text-amber-800 dark:bg-amber-900/60 dark:text-amber-200">
          AI draft
        </span>
        <SourceBadge source={note.source} />
        {note.model && <> · {note.model}</>}
        {note.prompt_version && <> · prompt {note.prompt_version}</>}
      </p>
      {note.text ? (
        <p>{note.text}</p>
      ) : (
        <p className="text-zinc-600 dark:text-zinc-400">
          Note unavailable: {note.error}. The status and findings above are unaffected.
        </p>
      )}
    </div>
  );
}

async function postJson(url: string, body: unknown): Promise<string | null> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (res.ok) return null;
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  return data.error ?? `Request failed (${res.status})`;
}

/** One extracted field: its current value, a marker if corrected, and an inline editor. */
function EditableField({
  entry,
  field,
  onChange,
}: {
  entry: EntryView;
  field: CorrectableField;
  onChange: () => Promise<void>;
}) {
  const fields = entry.fields as Record<CorrectableField, unknown>;
  const extracted = isFailure(entry.extracted) ? null : (entry.extracted as Record<CorrectableField, unknown>);
  const corrected = entry.corrected_fields.includes(field);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function open() {
    setValue(editText(field, fields[field]));
    setNote("");
    setError(null);
    setEditing(true);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const err = await postJson(`/api/entries/${entry.id}/corrections`, { field, value, note });
      if (err) {
        setError(err);
      } else {
        setEditing(false);
        await onChange();
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <dt className="pt-0.5 text-zinc-500">{FIELD_LABELS[field]}</dt>
      <dd className="font-mono text-xs leading-5">
        {editing ? (
          <form onSubmit={save} className="flex flex-col gap-1.5 font-sans">
            <input
              autoFocus
              aria-label={`New ${FIELD_LABELS[field]}`}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder={field === "po_id" ? "blank = none printed" : field.endsWith("_cents") ? "e.g. 25.00" : ""}
              className="w-48 rounded border border-zinc-300 bg-white px-2 py-1 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
            />
            <input
              aria-label="Correction note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Note (optional)"
              className="w-full max-w-sm rounded border border-zinc-300 bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-950"
            />
            {error && (
              <span role="alert" className="text-xs text-red-700 dark:text-red-300">
                {error}
              </span>
            )}
            <span className="flex gap-2">
              <button
                type="submit"
                disabled={saving}
                className="rounded bg-zinc-900 px-2 py-0.5 text-xs text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
              >
                {saving ? "Saving…" : "Save and recheck"}
              </button>
              <button type="button" onClick={() => setEditing(false)} className="text-xs text-zinc-500 hover:underline">
                Cancel
              </button>
            </span>
          </form>
        ) : (
          <span className="inline-flex flex-wrap items-baseline gap-x-2">
            <span>{formatFieldValue(field, fields[field])}</span>
            {corrected && (
              <>
                <span
                  title="Corrected by a reviewer"
                  className="rounded bg-blue-100 px-1 font-sans text-[10px] font-medium uppercase text-blue-800 dark:bg-blue-900/60 dark:text-blue-200"
                >
                  corrected
                </span>
                <span className="text-zinc-500 line-through" title="Original extraction">
                  {formatFieldValue(field, extracted?.[field])}
                </span>
              </>
            )}
            <button
              type="button"
              onClick={open}
              className="font-sans text-xs text-zinc-500 underline-offset-2 hover:text-zinc-900 hover:underline dark:hover:text-zinc-100"
            >
              Edit
            </button>
          </span>
        )}
      </dd>
    </>
  );
}

function ReviewPanel({ entry, onChange }: { entry: EntryView; onChange: () => Promise<void> }) {
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (entry.review_state === "reviewed") {
    const last = entry.history.findLast((h) => h.field === "review_state");
    return (
      <p>
        <span className="font-medium text-green-700 dark:text-green-300">Reviewed</span>
        {last && <span className="text-zinc-500"> · {new Date(last.created_at).toLocaleString()}</span>}
        {entry.review_note && <span className="block text-zinc-600 dark:text-zinc-400">“{entry.review_note}”</span>}
      </p>
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const err = await postJson(`/api/entries/${entry.id}/review`, { note });
      if (err) setError(err);
      else {
        setNote("");
        await onChange();
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-1.5">
      <p className="text-xs text-zinc-500">
        Pending. Marking reviewed records your decision; it doesn’t change the status the checks gave.
      </p>
      <textarea
        aria-label="Review note"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        rows={2}
        placeholder="Review note (required)"
        className="w-full rounded border border-zinc-300 bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-950"
      />
      {error && (
        <span role="alert" className="text-xs text-red-700 dark:text-red-300">
          {error}
        </span>
      )}
      <button
        type="submit"
        disabled={saving || note.trim() === ""}
        className="self-start rounded bg-zinc-900 px-3 py-1 text-xs text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
      >
        {saving ? "Saving…" : "Mark reviewed"}
      </button>
    </form>
  );
}

function History({ items }: { items: HistoryItem[] }) {
  if (items.length === 0) return <p className="text-zinc-500">No corrections or reviews yet.</p>;
  return (
    <ol className="space-y-1.5">
      {[...items].reverse().map((h) => (
        <li key={h.id} className="text-xs">
          <span className="text-zinc-500">{new Date(h.created_at).toLocaleString()}</span>{" "}
          {h.field === "review_state" ? (
            <b>Marked reviewed</b>
          ) : (
            <>
              <b>{FIELD_LABELS[h.field] ?? h.field}</b>:{" "}
              <span className="font-mono">
                {formatFieldValue(h.field, h.old_value)} → {formatFieldValue(h.field, h.new_value)}
              </span>
            </>
          )}
          {h.status_before && h.status_after && (
            <span className="ml-1 inline-flex items-center gap-1 text-zinc-500">
              · <StatusIcon status={h.status_before} />
              {h.status_before !== h.status_after && (
                <>
                  → <StatusIcon status={h.status_after} />
                </>
              )}
              {h.status_before === h.status_after ? h.status_before : `${h.status_before} → ${h.status_after}`}
            </span>
          )}
          {h.note && <span className="block pl-4 text-zinc-600 dark:text-zinc-400">“{h.note}”</span>}
        </li>
      ))}
    </ol>
  );
}

/** The numbers behind a finding, as stored by the engine. */
function findingDetail(f: Finding): string {
  switch (f.code) {
    case "EXTRACTION_FAILED":
      return `(${f.reason})`;
    case "DUPLICATE_OF":
      return `(${f.supplier_id} · ${f.invoice_number}, original entry #${f.original_file_id})`;
    case "PO_MISSING":
      return "";
    case "PO_UNKNOWN":
      return `(${f.po_id})`;
    case "PO_SUPPLIER_CONFLICT":
      return `(${f.po_id} belongs to ${f.po_supplier_id}, invoice is from ${f.invoice_supplier_id})`;
    case "SKU_MISMATCH":
      return `(billed ${f.billed_sku}, ordered ${f.ordered_sku})`;
    case "PRICE_MISMATCH":
      return `(billed ${money(f.billed_unit_cents)}, agreed ${money(f.agreed_unit_cents)})`;
    case "QTY_OVER_ORDERED":
    case "QTY_UNDER_ORDERED":
      return `(billed ${f.billed_quantity}, ordered ${f.ordered_quantity})`;
    case "QTY_OVER_RECEIVED":
    case "QTY_UNDER_RECEIVED":
      return `(billed ${f.billed_quantity}, received ${f.received_quantity})`;
    case "TOTAL_ARITHMETIC":
      return `(printed ${money(f.invoice_total_cents)}, quantity × unit price ${money(f.quantity_x_unit_cents)})`;
  }
}

function Preview({ entry }: { entry: EntryView }) {
  const src = `/api/entries/${entry.id}/file`;
  if (entry.media_type === "application/pdf") {
    return <iframe src={src} title={`Invoice ${entry.file_name}`} className="h-[480px] w-full rounded border border-zinc-200 bg-white dark:border-zinc-800" />;
  }
  if (entry.media_type) {
    // eslint-disable-next-line @next/next/no-img-element -- served from our own API, not a static asset
    return <img src={src} alt={`Invoice ${entry.file_name}`} className="w-full rounded border border-zinc-200 bg-white dark:border-zinc-800" />;
  }
  return <p className="text-zinc-500">The file could not be read, so there is no preview.</p>;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-zinc-500">{title}</h3>
      <div className="text-sm">{children}</div>
    </section>
  );
}
