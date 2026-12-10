"use client";

import { useState } from "react";

import { sendScarichi } from "@/lib/ruolo-scarichi-api";
import type { Matrix, MatrixCell } from "@/types/ruolo-scarichi";
import { RequestedImport } from "./requested-import";
import { Card, ErrorNote, euro, message, statusLabel, Table, useResource, type Access } from "./shared";

export const LAYOUTS = { separate: "Un avviso per anno", cumulative: "Avviso cumulativo", attachments: "Comunicazione con allegati annuali" };

function toggled<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

function Cell({ cell }: { cell?: MatrixCell }) {
  if (!cell) return <>—</>;
  return <>
    {cell.amount === null ? "Nessun riparto approvato" : euro(cell.amount)}
    {cell.hold_reason && <small className="block text-amber-800">Sospeso: {cell.hold_reason}</small>}
    {(cell.requested_amount || cell.requested_reference) && <small className="block text-amber-800">Già richiesto: {euro(cell.requested_amount)} {cell.requested_reference}</small>}
    {cell.notice && <small className="block">{statusLabel(cell.notice.status)}{cell.notice.outdated && ": riparto superato, da annullare e rigenerare"}</small>}
  </>;
}

export function PositionsPanel({ access, revision, onChange }: { access: Access; revision: number; onChange: () => void }) {
  const { data, error } = useResource<Matrix>(access.token, "/matrix", revision);
  const [query, setQuery] = useState("");
  const [payers, setPayers] = useState<string[]>([]);
  const [years, setYears] = useState<number[]>([]);
  const [layout, setLayout] = useState("separate");
  const [progress, setProgress] = useState<{ done: number; errors: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  if (!data) return error ? <ErrorNote error={error} /> : <p role="status">Caricamento posizioni...</p>;
  const rows = data.items.filter((row) => `${row.name} ${row.tax_code}`.toLowerCase().includes(query.trim().toLowerCase()));

  /** One request per payer: a failure stays isolated and a repeated run resumes. */
  async function prepare() {
    setBusy(true);
    const result = { done: 0, errors: [] as string[] };
    for (const code of payers) {
      try {
        await sendScarichi(access.token, "POST", "/notices", { tax_code: code, years, layout });
        result.done += 1;
      } catch (failure) {
        result.errors.push(`${code}: ${message(failure)}`);
      }
      setProgress({ ...result });
    }
    setBusy(false);
    onChange();
  }

  return <Card title="Posizioni pluriennali">
    <div className="flex flex-wrap gap-3">
      <input aria-label="Cerca contribuente" placeholder="Nome o CF/P.IVA" value={query} onChange={(event) => setQuery(event.target.value)} className="form-control max-w-sm" />
      <button type="button" className="btn-secondary" onClick={() => setPayers(rows.map((row) => row.tax_code))}>Seleziona i visibili</button>
      <button type="button" className="btn-secondary" onClick={() => setPayers([])}>Azzera selezione</button>
    </div>
    <Table head={["", "Contribuente", ...data.years.map((year) => <label key={year}><input type="checkbox" aria-label={`Anno ${year}`} checked={years.includes(year)} onChange={() => setYears(toggled(years, year))} /> {year}</label>), "Totale riparti"]}>
      {rows.map((row) => <tr key={row.tax_code}>
        <td><input type="checkbox" aria-label={`Seleziona ${row.name}`} checked={payers.includes(row.tax_code)} onChange={() => setPayers(toggled(payers, row.tax_code))} /></td>
        <td>{row.subject_id ? <a className="underline" href={`/utenze/${row.subject_id}`}>{row.name}</a> : row.name}<br /><small>{row.tax_code}</small></td>
        {data.years.map((year) => <td key={year}><Cell cell={row.years[year]} /></td>)}
        <td>{euro(row.total)}</td>
      </tr>)}
    </Table>
    {access.canManage && <div className="flex flex-wrap items-center gap-3">
      <select aria-label="Formato avvisi" value={layout} onChange={(event) => setLayout(event.target.value)} className="form-control max-w-xs">{Object.entries(LAYOUTS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
      <button type="button" className="btn-primary" disabled={busy || payers.length === 0 || years.length === 0} onClick={() => void prepare()}>Prepara bozze per {payers.length} contribuenti</button>
    </div>}
    {progress && <p role="status" className="text-sm">{progress.done} pronti, {progress.errors.length} non preparati.</p>}
    {progress && <ul aria-label="Avvisi non preparati" className="text-sm text-rose-800">{progress.errors.map((text) => <li key={text}>{text}</li>)}</ul>}
    {access.canManage && <RequestedImport token={access.token} onChange={onChange} />}
  </Card>;
}
