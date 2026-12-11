"use client";

import { useState } from "react";

import type { Matrix, MatrixCell } from "@/types/ruolo-scarichi";
import { RequestedImport } from "./requested-import";
import { Card, ErrorNote, euro, statusLabel, Table, useResource, type Access } from "./shared";

function Cell({ cell }: { cell?: MatrixCell }) {
  if (!cell) return <>—</>;
  return <>
    {cell.amount === null ? "Nessun riparto approvato" : euro(cell.amount)}
    {cell.hold_reason && <small className="block text-amber-800">Sospeso: {cell.hold_reason}</small>}
    {(cell.requested_amount || cell.requested_reference) && <small className="block text-amber-800">Già richiesto: {euro(cell.requested_amount)} {cell.requested_reference}</small>}
    {cell.notice && <small className="block">{statusLabel(cell.notice.status)}{cell.notice.outdated && ": riparto superato, da annullare e rigenerare"}</small>}
  </>;
}

/** Every payer across the years, to consult; the drafts are made by the guided procedure only. */
export function PositionsPanel({ access, revision, onChange }: { access: Access; revision: number; onChange: () => void }) {
  const { data, error } = useResource<Matrix>(access.token, "/matrix", revision);
  const [query, setQuery] = useState("");
  if (!data) return error ? <ErrorNote error={error} /> : <p role="status">Caricamento posizioni...</p>;
  const visible = data.items.filter((row) => `${row.name} ${row.tax_code}`.toLowerCase().includes(query.trim().toLowerCase()));
  return <Card title="Posizioni pluriennali">
    <input aria-label="Cerca contribuente" placeholder="Nome o CF/P.IVA" value={query} onChange={(event) => setQuery(event.target.value)} className="form-control max-w-sm" />
    <Table head={["Contribuente", ...data.years.map(String), "Totale riparti"]}>
      {visible.map((row) => <tr key={row.tax_code}>
        <td>{row.subject_id ? <a className="underline" href={`/utenze/${row.subject_id}`}>{row.name}</a> : row.name}<br /><small>{row.tax_code}</small></td>
        {data.years.map((year) => <td key={year}><Cell cell={row.years[year]} /></td>)}
        <td>{euro(row.total)}</td>
      </tr>)}
    </Table>
    {access.canManage && <RequestedImport token={access.token} onChange={onChange} />}
  </Card>;
}
