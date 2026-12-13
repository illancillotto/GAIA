"use client";

import type { FormEvent } from "react";

import { Card, ErrorNote, euro, Table, useResource } from "@/components/ruolo/crea-avviso/shared";
import { Field, inputClass, Pagination } from "@/components/ruolo/notice-register/presentation";
import { queryString } from "@/components/ruolo/notice-register/client";
import type { Debtor, DebtorPage, Situation } from "@/types/ruolo-morosi";

import { Badge, day, readDebtors, SituationBadge, SITUATIONS } from "./shared";

const PAGE_SIZE = 25;
const KEYS = Object.keys(SITUATIONS) as Situation[];
/** Older years are almost all tax-collection files already handed over: shown only on request. */
export const INITIAL_FILTERS = { q: "", year_from: "2018", year_to: "", situation: "", min_amount: "", order: "residuo" };
export type Filters = typeof INITIAL_FILTERS;
export type ListState = { filters: Filters; page: number };

function FilterForm({ filters, onApply }: { filters: Filters; onApply: (filters: Filters) => void }) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const read = (name: keyof Filters) => String(form.get(name)).trim();
    onApply({ q: read("q"), year_from: read("year_from"), year_to: read("year_to"), situation: read("situation"), min_amount: read("min_amount"), order: read("order") });
  }
  return <form aria-label="Filtri avvisi morosi" onSubmit={submit} className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
    <Field label="Cerca contribuente"><input className={inputClass} name="q" type="search" placeholder="Nome, CF, P.IVA o numero avviso" minLength={3} maxLength={100} defaultValue={filters.q} /></Field>
    <Field label="Dall'anno"><input className={inputClass} name="year_from" type="number" min={1900} max={9999} defaultValue={filters.year_from} /></Field>
    <Field label="All'anno"><input className={inputClass} name="year_to" type="number" min={1900} max={9999} defaultValue={filters.year_to} /></Field>
    <Field label="Situazione"><select className={inputClass} name="situation" defaultValue={filters.situation}><option value="">Tutte</option>
      {KEYS.map((key) => <option key={key} value={key}>{SITUATIONS[key]}</option>)}</select></Field>
    <Field label="Residuo minimo (€)"><input className={inputClass} name="min_amount" type="number" min={0} step="0.01" defaultValue={filters.min_amount} /></Field>
    <Field label="Ordina per"><select className={inputClass} name="order" defaultValue={filters.order}>
      <option value="residuo">Residuo più alto</option><option value="anno">Anno più vecchio</option><option value="nome">Nome</option></select></Field>
    <button className="btn-primary" type="submit">Applica filtri</button>
  </form>;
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
    <td><button type="button" className="text-left font-medium text-[#1D4E35] underline" onClick={() => onSelect(debtor.subject_id)}>{name}</button>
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
  return <div className="space-y-5">
    <Card title="Filtri"><FilterForm filters={state.filters} onApply={(filters) => onState({ filters, page: 1 })} /></Card>
    <ErrorNote error={error} />
    {data === null && error === null && <p role="status">Caricamento avvisi morosi...</p>}
    {data && <><Totals page={data} /><Card title="Contribuenti">
      {data.items.length === 0 ? <p>Nessun contribuente per i filtri selezionati.</p> : <Table label="Contribuenti morosi" head={["Contribuente", "Anni", "Avvisi", "Residuo", "Atti"]}>
        {data.items.map((debtor) => <DebtorRow key={debtor.subject_id} debtor={debtor} onSelect={onSelect} />)}</Table>}
      <Pagination page={state.page} pageSize={PAGE_SIZE} total={data.total} onPage={(page) => onState({ ...state, page })} />
    </Card></>}
  </div>;
}
