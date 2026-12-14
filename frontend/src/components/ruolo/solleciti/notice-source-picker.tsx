"use client";

import { useState, type FormEvent } from "react";
import { request } from "@/lib/api";
import { NOTICE_FIELD, NoticeError, NoticePanel, noticeMoney } from "./notice-edit-ui";

export const CUMULATIVE_API = "/ruolo/tributi/solleciti/cumulativi";
export type NoticeResult = { id: string; number: string; name: string | null; years: number[]; tax_code: string };
export type NoticeSource = NoticeResult & {
  subject_id: string;
  positions: NoticeSourcePosition[];
};

type Amount = string | null | undefined;
export type NoticeSourcePosition = {
  anno_tributario: number; saldo_amount: string; codice_utenza: string | null;
  importo_totale_0648?: Amount; importo_totale_0668?: Amount; importo_totale_0985?: Amount;
  surcharge_amount?: Amount; interest_amount?: Amount; paid_amount?: Amount;
};

const BREAKDOWN: [keyof NoticeSourcePosition, string][] = [
  ["importo_totale_0648", "0648 manutenzione"], ["importo_totale_0668", "0668 irrigazione"],
  ["importo_totale_0985", "0985 istituzionale"], ["surcharge_amount", "Maggiorazione"],
  ["interest_amount", "Interessi"], ["paid_amount", "Pagato"],
];

/** The voices of the residual that are not zero: tributes, surcharge, interest, payments. */
export function positionBreakdown(position: NoticeSourcePosition): [string, number][] {
  return BREAKDOWN.flatMap(([key, label]) => {
    const amount = Number(position[key] ?? 0);
    if (!amount) return [];
    return [[label, key === "paid_amount" ? -amount : amount] as [string, number]];
  });
}

export function cumulativeHeaders(token: string) {
  return { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
}

function accountLabel(value: string | null) {
  return value && !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{6,12}$/i.test(value) ? ` · Utenza ${value}` : "";
}

function IncludedNotices({ selected, onRemove, busy }: { selected: NoticeSource[]; onRemove: (id: string) => void; busy: boolean }) {
  return <ul aria-label="Avvisi inclusi" className="divide-y divide-[#e3e9e3] rounded-xl border border-[#e3e9e3] bg-[#f7f9f6]">
    {selected.map((source, index) => <li key={source.id} className="flex flex-wrap items-start justify-between gap-2 px-4 py-3">
      <div className="min-w-0">
        <p className="break-words font-medium text-slate-900">{source.number} <span className="font-normal text-slate-600">· {source.name}</span></p>
        <ul className="mt-1 grid gap-1">
          {source.positions.map((position, positionIndex) => <li className="flex flex-wrap items-baseline gap-x-3 text-sm text-slate-600" key={positionIndex}>
            <span>{position.anno_tributario}{accountLabel(position.codice_utenza)}</span>
            <strong className="font-semibold tabular-nums text-[#213d33]">{noticeMoney(position.saldo_amount)}</strong>
            <PositionBreakdown position={position} />
          </li>)}
        </ul>
      </div>
      {index === 0
        ? <span className="rounded-full bg-[#e6eee6] px-2.5 py-1 text-xs font-medium text-[#315447]">Avviso di partenza</span>
        : <button type="button" className="btn-secondary" aria-label={`Rimuovi avviso ${source.number}`} disabled={busy} onClick={() => onRemove(source.id)}>Rimuovi</button>}
    </li>)}
  </ul>;
}

function PositionBreakdown({ position }: { position: NoticeSourcePosition }) {
  const rows = positionBreakdown(position);
  if (!rows.length) return null;
  return <dl aria-label={`Dettaglio ${position.anno_tributario}`} className="flex basis-full flex-wrap gap-x-4 gap-y-0.5 text-xs text-slate-600">
    {rows.map(([label, amount]) => <div key={label} className="flex gap-1">
      <dt>{label}</dt><dd className="tabular-nums text-slate-800">{noticeMoney(amount)}</dd>
    </div>)}
  </dl>;
}

function NoticeResults({ results, selected, busy, onAdd }: { results: NoticeResult[]; selected: NoticeSource[]; busy: boolean; onAdd: (id: string) => void }) {
  if (!results.length) return <p role="status" className="text-sm text-slate-600">Nessun avviso trovato.</p>;
  const selectedIds = new Set(selected.map(source => source.id));
  return <ul aria-label="Risultati avvisi" className="max-h-64 divide-y overflow-y-auto rounded-xl border border-[#e3e9e3]">
    {results.map(row => {
      const included = selectedIds.has(row.id);
      return <li key={row.id}>
        <button type="button" className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-emerald-50 focus-visible:bg-emerald-50 disabled:opacity-60" onClick={() => onAdd(row.id)} disabled={busy || selected.length >= 10 || included}>
          <span className="min-w-0">
            <strong className="block break-words text-sm text-slate-900">{row.number} · {row.name}</strong>
            <span className="mt-0.5 block break-words text-xs text-slate-600">{row.years.join(", ")} · {row.tax_code}</span>
          </span>
          <span className="shrink-0 rounded-full bg-[#e6eee6] px-2.5 py-1 text-xs font-semibold text-[#315447]">{included ? "Incluso" : "Aggiungi"}</span>
        </button>
      </li>;
    })}
  </ul>;
}

export function NoticeSourcePicker({ token, selected, onChange }: { token: string; selected: NoticeSource[]; onChange: (value: NoticeSource[]) => void }) {
  const [term, setTerm] = useState("");
  const [results, setResults] = useState<NoticeResult[]>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function loadNotices<T>(query: string, onLoaded: (value: T) => void) {
    setError("");
    setBusy(true);
    try {
      onLoaded(await request<T>(`${CUMULATIVE_API}/avvisi${query}`, { headers: cumulativeHeaders(token) }));
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }

  function search(event: FormEvent) {
    event.preventDefault();
    setResults(undefined);
    void loadNotices<NoticeResult[]>(`?q=${encodeURIComponent(term.trim())}`, setResults);
  }

  function add(id: string) {
    void loadNotices<NoticeSource>(`/${id}`, source => onChange([...selected, source]));
  }

  return <NoticePanel title="Avvisi inclusi">
    <IncludedNotices selected={selected} busy={busy} onRemove={id => onChange(selected.filter(source => source.id !== id))} />
    <form className="grid items-end gap-2 sm:grid-cols-[minmax(0,1fr)_auto]" onSubmit={search}>
      <label className="grid gap-1.5 text-sm font-medium">Cerca altri avvisi
        <input className={NOTICE_FIELD} placeholder="Numero, utenza, nominativo o CF/P.IVA" required minLength={2} maxLength={100} value={term} onChange={event => setTerm(event.target.value)} />
      </label>
      <button className="btn-secondary" disabled={busy}>Cerca avvisi</button>
    </form>
    {error && <NoticeError>{error}</NoticeError>}
    {results && <NoticeResults results={results} selected={selected} busy={busy} onAdd={id => void add(id)} />}
  </NoticePanel>;
}
