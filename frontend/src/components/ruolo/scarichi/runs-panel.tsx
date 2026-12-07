"use client";

import { useState } from "react";

import { downloadScarichi, readScarichi, sendScarichi } from "@/lib/ruolo-scarichi-api";
import type { ComparisonRow, RunPayer, ScarichiRun, Simulation } from "@/types/ruolo-scarichi";
import { Card, ErrorNote, euro, FieldsForm, ReasonButton, squareMetres, statusLabel, Table, useCommand, useResource, type Access } from "./shared";
import type { DetailProps } from "./year-detail";

function PayerTable({ payers }: { payers: RunPayer[] }) {
  return <Table head={["Contribuente", "Superficie", "Ponderata", "Importo"]}>
    {payers.map((payer) => <tr key={payer.tax_code}><td>{payer.name}<br /><small>{payer.tax_code}</small></td><td>{squareMetres(payer.surface)}</td><td>{Number(payer.weighted).toLocaleString("it-IT", { useGrouping: true })}</td><td>{euro(payer.amount)}</td></tr>)}
  </Table>;
}

export function RunsPanel({ access, detail, revision, onChange }: DetailProps) {
  const command = useCommand(onChange);
  const [selected, setSelected] = useState<string | null>(null);
  const [simulation, setSimulation] = useState<Simulation | null>(null);
  return <Card title={`Riparti ${detail.year}`}>
    <ErrorNote error={command.error} />
    {detail.runs.length === 0 && <p className="text-sm text-slate-600">Nessun riparto calcolato.</p>}
    <ul className="space-y-1 text-sm">{detail.runs.map((run) => <li key={run.id}><button type="button" className="underline" onClick={() => setSelected(run.id)}>Versione {run.version}</button> · {statusLabel(run.status)} · {euro(run.allocated)}</li>)}</ul>
    {selected && <RunDetail key={selected} id={selected} access={access} revision={revision} others={detail.runs.filter((run) => run.id !== selected)} onChange={onChange} />}
    {access.canManage && <FieldsForm label="Simula senza salvare" busy={command.busy} fields={[{ name: "amount", label: "Importo ipotetico (vuoto: quello dell'annualità)" }]} onSubmit={({ amount }) => void command.run(async () => setSimulation(await sendScarichi(access.token, "POST", `/years/${detail.year}/simulate`, { amount: amount && amount.replace(",", ".") })))} />}
    {simulation && <div className="space-y-2"><p role="status" className="text-sm">Simulazione senza effetti: {euro(simulation.allocated)} su {euro(simulation.amount)}.</p><PayerTable payers={simulation.payers} /></div>}
  </Card>;
}

function RunDetail({ id, access, revision, others, onChange }: { id: string; access: Access; revision: number; others: { id: string; version: number }[]; onChange: () => void }) {
  const command = useCommand(onChange);
  const [threshold, setThreshold] = useState("20");
  const [comparison, setComparison] = useState<ComparisonRow[] | null>(null);
  const { data: run, error } = useResource<ScarichiRun>(access.token, `/runs/${id}`, revision);
  if (!run) return <ErrorNote error={error} />;
  const check = run.reconciliation;
  return <div className="space-y-3 rounded-xl border border-slate-200 p-4">
    <ErrorNote error={command.error} />
    <p className="text-sm">Ripartiti {euro(run.allocated)} su {euro(run.amount)}. Residuo da arrotondamento: {euro(run.residual)}. Coefficiente {run.coefficient.replace(".", ",")}, regola {run.rules_version}.</p>
    {check && <p className="text-sm">Confronto con l&apos;Excel: {check.compared} contribuenti, {check.differences.length} differenze, totale Excel {euro(check.expected_total)}.</p>}
    <ul className="list-disc pl-5 text-sm text-amber-800">{run.anomalies.map((item) => <li key={item.code}>{item.message}</li>)}</ul>
    <div className="flex flex-wrap gap-2">
      {access.canApprove && run.status === "calculated" && <ReasonButton label="Approva riparto" busy={command.busy} onConfirm={(reason) => void command.run(() => sendScarichi(access.token, "POST", `/runs/${id}/approve`, { reason }))} />}
      <button type="button" className="btn-secondary" disabled={command.busy} onClick={() => void command.run(() => downloadScarichi(access.token, `/runs/${id}/export.csv`, `riparto_${run.year}_v${run.version}.csv`))}>Scarica CSV</button>
      {others.length > 0 && <label className="text-sm">Soglia di variazione % <input aria-label="Soglia di variazione" type="number" min="0" value={threshold} onChange={(event) => setThreshold(event.target.value)} className="form-control inline-block w-24" /></label>}
      {others.map((other) => <button key={other.id} type="button" className="btn-secondary" disabled={command.busy || !threshold} onClick={() => void command.run(async () => setComparison((await readScarichi<{ items: ComparisonRow[] }>(access.token, `/runs/${id}/compare/${other.id}?threshold=${threshold}`)).items))}>Confronta con versione {other.version}</button>)}
    </div>
    {comparison && <Table head={["Contribuente", "Prima", "Ora", "Differenza", "Variazione"]}>
      {comparison.map((row) => <tr key={row.tax_code} className={row.flagged ? "bg-amber-50" : ""}><td>{row.name}</td><td>{euro(row.previous)}</td><td>{euro(row.amount)}</td><td>{euro(row.difference)}</td><td>{row.variation === null ? "Nuovo" : `${row.variation.replace(".", ",")}%`}</td></tr>)}
    </Table>}
    <PayerTable payers={run.payers} />
  </div>;
}
