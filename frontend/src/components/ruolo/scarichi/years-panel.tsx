"use client";

import { useState } from "react";

import { sendScarichi } from "@/lib/ruolo-scarichi-api";
import type { ScarichiYear } from "@/types/ruolo-scarichi";
import { Card, ErrorNote, euro, FieldsForm, squareMetres, Table, useCommand, type Access } from "./shared";

type Outcome = { year: number; run: { version: number } | null; error: string | null };

function RunOutcomes({ outcomes }: { outcomes: Outcome[] }) {
  if (outcomes.length === 0) return null;
  return <ul aria-label="Esito dei calcoli" className="text-sm">
    {outcomes.map((item) => <li key={item.year} className={item.run ? "text-emerald-800" : "text-rose-800"}>{item.year}: {item.run ? `calcolata la versione ${item.run.version}` : item.error}</li>)}
  </ul>;
}

/** «53 inviati · 6 da inviare»; before any notice, whether the office allows them. */
function noticesLabel(row: ScarichiYear, count?: { todo: number; sent: number }): string {
  if (!count) return row.notices_cleared ? "Nessuno, autorizzati" : "Non autorizzati";
  return `${count.sent} inviati · ${count.todo} da inviare`;
}

export function YearsPanel({ access, years, notices, selected, onSelect, onChange }: {
  access: Access; years: ScarichiYear[]; notices?: Map<number, { todo: number; sent: number }>; selected: number | null; onSelect: (year: number) => void; onChange: () => void;
}) {
  const command = useCommand(onChange);
  const [checked, setChecked] = useState<number[]>([]);
  const [outcomes, setOutcomes] = useState<Outcome[]>([]);
  function toggle(year: number) {
    setChecked((current) => current.includes(year) ? current.filter((value) => value !== year) : [...current, year]);
  }
  function calculate() {
    void command.run(async () => setOutcomes((await sendScarichi<{ items: Outcome[] }>(access.token, "POST", "/runs", { years: checked })).items));
  }
  return <Card title="Annualità">
    <ErrorNote error={command.error} />
    {years.length === 0 && <p className="text-sm text-slate-600">Nessuna annualità. Creane una, in qualsiasi ordine.</p>}
    {years.length > 0 && <Table head={["", "Anno", "Importo da ripartire", "Superfici", "Contribuenti", "Da verificare", "Riparto", "Avvisi"]}>
      {years.map((row) => <YearRow key={row.year} row={row} notices={noticesLabel(row, notices?.get(row.year))} selected={row.year === selected} checked={checked.includes(row.year)} onToggle={() => toggle(row.year)} onSelect={() => onSelect(row.year)} />)}
    </Table>}
    {access.canManage && <div className="space-y-4">
      <button type="button" className="btn-primary" disabled={command.busy || checked.length === 0} onClick={calculate}>Calcola le annualità selezionate</button>
      <RunOutcomes outcomes={outcomes} />
      <FieldsForm label="Crea annualità" busy={command.busy} fields={[{ name: "year", label: "Nuovo anno", required: true }]} onSubmit={(values) => void command.run(() => sendScarichi(access.token, "POST", "/years", { year: Number(values.year) }))} />
    </div>}
  </Card>;
}

function YearRow({ row, notices, selected, checked, onToggle, onSelect }: { row: ScarichiYear; notices: string; selected: boolean; checked: boolean; onToggle: () => void; onSelect: () => void }) {
  return <tr className={selected ? "bg-[#eef3ea]" : ""}>
    <td><input type="checkbox" aria-label={`Seleziona ${row.year}`} checked={checked} onChange={onToggle} /></td>
    <td><button type="button" className="font-semibold underline" onClick={onSelect}>{row.year}</button>{row.closed && " (chiusa)"}</td>
    <td>{euro(row.amount)}</td>
    <td>{row.areas} · {squareMetres(row.surface)}</td>
    <td>{row.payers}{row.held > 0 && ` (${row.held} sospesi)`}</td>
    <td>{row.unverified}</td>
    <td>{row.approved_run_id ? "Approvato" : row.runs.length > 0 ? "Da approvare" : "Non calcolato"}</td>
    <td>{notices}</td>
  </tr>;
}
