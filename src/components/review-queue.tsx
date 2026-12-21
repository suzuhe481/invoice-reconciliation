"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import type { EntryView } from "@/lib/ingest";
import type { Finding, References, Status, Summary } from "@/lib/reconcile";
import { isFailure, STATUSES } from "@/lib/reconcile";
import {
  calculationSteps,
  FILTERS,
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

type QueueData = { entries: EntryView[]; summary: Summary; references: References };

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

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-6 py-10">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Invoice review queue</h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Status, amounts and findings are calculated in code. The AI only reads the invoice fields.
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
                        <Details entry={entry} entries={data.entries} references={data.references} />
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

function Details({ entry, entries, references }: { entry: EntryView; entries: EntryView[]; references: References }) {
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
            <p className="text-red-700 dark:text-red-300">{fields.reason}</p>
          ) : (
            <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1">
              <Field name="Invoice number" value={fields.invoice_number} />
              <Field name="Supplier" value={fields.supplier_id} />
              <Field name="PO reference" value={fields.po_id ?? "none printed"} />
              <Field name="SKU" value={fields.sku} />
              <Field name="Quantity" value={String(fields.quantity)} />
              <Field name="Unit price" value={`${money(fields.unit_cents)} (${fields.unit_cents}¢)`} />
              <Field name="Printed total" value={`${money(fields.total_cents)} (${fields.total_cents}¢)`} />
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
      </div>
    </div>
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

function Field({ name, value }: { name: string; value: string }) {
  return (
    <>
      <dt className="text-zinc-500">{name}</dt>
      <dd className="font-mono text-xs leading-5">{value}</dd>
    </>
  );
}
