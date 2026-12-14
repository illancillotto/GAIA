"use client";

import { type ChangeEvent, useCallback, useEffect, useState } from "react";

import { Card, ErrorNote, euro, Table, useResource } from "@/components/ruolo/crea-avviso/shared";
import { Pagination } from "@/components/ruolo/notice-register/presentation";
import { SearchIcon } from "@/components/ui/icons";
import { queryString } from "@/components/ruolo/notice-register/client";
import type { Debtor, DebtorPage, Situation } from "@/types/ruolo-morosi";

import { Badge, day, readDebtors, SituationBadge, SITUATIONS } from "./shared";

const PAGE_SIZE = 25;
const KEYS = Object.keys(SITUATIONS) as Situation[];
/** Older years are almost all tax-collection files already handed over: shown only on request. */
export const INITIAL_FILTERS = { q: "", year_from: "2018", year_to: "", situation: "", min_amount: "", order: "residuo" };
export type Filters = typeof INITIAL_FILTERS;
export type ListState = { filters: Filters; page: number };

const SEARCH_DELAY_MS = 350;
const small = "rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm text-gray-900 shadow-sm outline-none placeholder:text-gray-400";

const clean = (filters: Filters): Filters => Object.fromEntries(Object.entries(filters).map(([key, value]) => [key, value.trim()])) as Filters;
const sameFilters = (left: Filters, right: Filters) => (Object.keys(left) as (keyof Filters)[]).every((key) => left[key] === right[key]);
const yearReady = (value: string) => value === "" || /^\d{4}$/.test(value);
/** A search starts only on a usable text and on complete years, as in the notice list. */
const ready = (filters: Filters) => (filters.q === "" || filters.q.length >= 3) && yearReady(filters.year_from) && yearReady(filters.year_to);

function SearchHint({ q }: { q: string }) {
  if (q === "") return <p className="text-sm text-gray-500">Digita almeno 3 caratteri: nome, CF, P.IVA o numero avviso. La ricerca parte da sola.</p>;
  if (q.length < 3) return <p className="text-sm text-gray-500">Inserisci almeno 3 caratteri per avviare la ricerca.</p>;
  return null;
}

function FilterForm({ filters, onApply }: { filters: Filters; onApply: (filters: Filters) => void }) {
  const [draft, setDraft] = useState(filters);
  useEffect(() => {
    const next = clean(draft);
    if (!ready(next) || sameFilters(next, filters)) return;
    const timer = window.setTimeout(() => onApply(next), SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [draft, filters, onApply]);
  const set = (name: keyof Filters) => (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setDraft({ ...draft, [name]: event.target.value });
  function reset() { setDraft(INITIAL_FILTERS); onApply(INITIAL_FILTERS); }
  return <section aria-label="Ricerca contribuenti morosi" className="panel-card space-y-4">
    <div><p className="section-title">Ricerca contribuenti</p>
      <p className="section-copy">Cerca per nome, codice fiscale, partita IVA o numero avviso e restringi per anni, situazione e residuo.</p></div>
    <label className="flex items-center gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 shadow-sm">
      <span className="sr-only">Cerca contribuente</span>
      <SearchIcon className="h-5 w-5 shrink-0 text-gray-400" />
      <input className="w-full border-0 bg-transparent text-sm text-gray-900 outline-none placeholder:text-gray-400" type="search" placeholder="Es. Rossi, RSSMRA80A01H501Z, 01234567890, 020180000000011" maxLength={100} value={draft.q} onChange={set("q")} />
    </label>
    <SearchHint q={draft.q.trim()} />
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[repeat(5,minmax(0,1fr))_auto]">
      <label className="grid gap-1 text-xs font-medium text-gray-600">Dall&apos;anno<input className={small} type="number" inputMode="numeric" min={1900} max={9999} value={draft.year_from} onChange={set("year_from")} /></label>
      <label className="grid gap-1 text-xs font-medium text-gray-600">All&apos;anno<input className={small} type="number" inputMode="numeric" min={1900} max={9999} placeholder="Tutti" value={draft.year_to} onChange={set("year_to")} /></label>
      <label className="grid gap-1 text-xs font-medium text-gray-600">Situazione<select className={small} value={draft.situation} onChange={set("situation")}><option value="">Tutte</option>
        {KEYS.map((key) => <option key={key} value={key}>{SITUATIONS[key]}</option>)}</select></label>
      <label className="grid gap-1 text-xs font-medium text-gray-600">Residuo minimo (€)<input className={small} type="number" min={0} step="0.01" placeholder="Nessuno" value={draft.min_amount} onChange={set("min_amount")} /></label>
      <label className="grid gap-1 text-xs font-medium text-gray-600">Ordina per<select className={small} value={draft.order} onChange={set("order")}>
        <option value="residuo">Residuo più alto</option><option value="anno">Anno più vecchio</option><option value="nome">Nome</option></select></label>
      <button type="button" className="self-end rounded-xl border border-[#d6e5db] bg-white px-4 py-3 text-sm font-medium text-[#1D4E35] transition hover:bg-[#f3f8f5]" onClick={reset}>Reset</button>
    </div>
  </section>;
}

function Figure({ label, value, note }: { label: string; value: string; note: string }) {
  return <div className="rounded-2xl border border-[#d8dfd3] bg-white p-4">
    <dt className="text-sm text-gray-600">{label}</dt>
    <dd className="mt-1 text-xl font-semibold text-slate-900">{value}</dd><dd className="text-xs text-gray-600">{note}</dd>
  </div>;
}

function Totals({ page }: { page: DebtorPage }) {
  const hidden = [
    page.unassigned > 0 && `avvisi scaduti senza contribuente collegato: ${page.unassigned}`,
    page.unreadable > 0 && `avvisi con importo non leggibile: ${page.unreadable}`,
  ].filter(Boolean);
  return <div className="space-y-3">
    <dl aria-label="Totali dei filtri" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
      <Figure label="Residuo scaduto" value={euro(page.residual)} note={`${page.total} contribuenti, ${page.notices} avvisi. Rateizzato: ${euro(page.installment_residual)}`} />
      {KEYS.map((key) => <Figure key={key} label={SITUATIONS[key]} value={euro(page.situations[key]?.residual ?? "0")} note={`${page.situations[key]?.notices ?? 0} avvisi`} />)}
    </dl>
    <p className="text-sm text-gray-600">Residui letti da inCASS, ultimo aggiornamento {day(page.synced_at)}. Solo ruoli ordinari scaduti: accorpati, violazioni e altri ruoli speciali sono nella scheda del contribuente. «Senza atto» indica che nessun atto del registro riporta quell&apos;avviso.</p>
    {hidden.length > 0 && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Fuori da questo elenco: {hidden.join("; ")}.</p>}
  </div>;
}

function DebtorRow({ debtor, onSelect }: { debtor: Debtor; onSelect: (id: string) => void }) {
  const name = debtor.display_name ?? "Nominativo non disponibile";
  return <tr>
    <td><button type="button" className="text-left font-medium text-[#1D4E35] underline" title="Apri la scheda del contribuente" onClick={() => onSelect(debtor.subject_id)}>{name}</button>
      <div className="text-xs text-gray-600">{debtor.tax_code ?? "CF non disponibile"}</div>{debtor.deceased && <Badge text="Deceduto" />}</td>
    <td>{debtor.years.join(", ")}</td>
    <td>{debtor.notices}</td>
    <td className="whitespace-nowrap font-medium">{euro(debtor.residual)}{Number(debtor.installment_residual) > 0 && <div className="text-xs font-normal text-gray-600">di cui rateizzato {euro(debtor.installment_residual)}</div>}</td>
    <td><div className="flex flex-wrap gap-1">{KEYS.map((key) => debtor.situations[key] && <SituationBadge key={key} situation={key} count={debtor.situations[key].notices} />)}</div></td>
  </tr>;
}

export function ListPanel({ token, state, onState, onSelect }: { token: string; state: ListState; onState: (state: ListState) => void; onSelect: (id: string) => void }) {
  const path = `?${queryString({ ...state.filters, page: String(state.page), page_size: String(PAGE_SIZE) })}`;
  const { data, error } = useResource<DebtorPage>(token, path, 0, readDebtors);
  const apply = useCallback((filters: Filters) => onState({ filters, page: 1 }), [onState]);
  return <div className="space-y-5">
    <FilterForm filters={state.filters} onApply={apply} />
    <ErrorNote error={error} />
    {data === null && error === null && <p role="status">Caricamento avvisi morosi...</p>}
    {data && <><Totals page={data} /><Card title="Contribuenti">
      {data.items.length === 0 ? <p>Nessun contribuente per i filtri selezionati.</p> : <Table label="Contribuenti morosi" head={["Contribuente", "Anni", "Avvisi", "Residuo", "Atti"]}>
        {data.items.map((debtor) => <DebtorRow key={debtor.subject_id} debtor={debtor} onSelect={onSelect} />)}</Table>}
      <Pagination page={state.page} pageSize={PAGE_SIZE} total={data.total} onPage={(page) => onState({ ...state, page })} />
    </Card></>}
  </div>;
}
