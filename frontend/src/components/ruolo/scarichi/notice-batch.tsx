"use client";

import { useState } from "react";

import { sendScarichi } from "@/lib/ruolo-scarichi-api";
import type { NoticeLayout, NoticePlan, NoticePlanItem } from "@/types/ruolo-scarichi";
import { LAYOUTS } from "./positions-panel";
import { ErrorNote, euro, message, Table, type Access } from "./shared";

const CLASSES = { comune: "Comune", ente: "Ente", privato: "Privato" };
const STATES = { new: "Da creare", existing: "Bozza già pronta", conflict: "Avviso diverso già attivo" };
type Progress = { done: number; total: number; errors: string[] };

/** Drafts for the selected years in two clicks: preview, then one request per draft. */
export function NoticeBatch({ access, years, onChange }: { access: Access; years: number[]; onChange: () => void }) {
  const [layout, setLayout] = useState<NoticeLayout>("cumulative");
  const [plan, setPlan] = useState<NoticePlan | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const todo = plan?.items.filter((item) => item.state === "new") ?? [];

  async function preview() {
    setBusy(true); setError(null); setProgress(null);
    try { setPlan(await sendScarichi<NoticePlan>(access.token, "POST", "/notices/plan", { years, layout })); }
    catch (failure) { setError(message(failure)); }
    setBusy(false);
  }

  async function create(items: NoticePlanItem[], chosen: NoticeLayout) {
    setBusy(true);
    const result: Progress = { done: 0, total: items.length, errors: [] };
    for (const item of items) {
      try { await sendScarichi(access.token, "POST", "/notices", { tax_code: item.tax_code, years: item.years, layout: chosen }); }
      catch (failure) { result.errors.push(`${item.name}: ${message(failure)}`); }
      result.done += 1;
      setProgress({ ...result, errors: [...result.errors] });
    }
    setBusy(false); setPlan(null); onChange();
  }

  return <div className="space-y-3">
    <div className="flex flex-wrap items-center gap-3">
      <select aria-label="Impaginazione degli avvisi" value={layout} onChange={(event) => { setLayout(event.target.value as NoticeLayout); setPlan(null); }} className="form-control w-72">
        {Object.entries(LAYOUTS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
      <button type="button" className="btn-primary" disabled={busy || years.length === 0} onClick={() => void preview()}>Prepara le bozze degli avvisi</button>
    </div>
    <ErrorNote error={error} />
    {plan && <PlanPreview plan={plan} todo={todo.length} busy={busy} onConfirm={() => void create(todo, plan.layout)} />}
    {progress && <div role="status" className="text-sm">
      Creazione {progress.done} di {progress.total}{progress.done === progress.total && ": bozze pronte nella scheda Avvisi"}
      {progress.errors.length > 0 && <ul className="text-rose-800">{progress.errors.map((line) => <li key={line}>{line}</li>)}</ul>}
    </div>}
  </div>;
}

export function PlanPreview({ plan, todo, busy, onConfirm }: { plan: NoticePlan; todo: number; busy: boolean; onConfirm: () => void }) {
  return <section aria-label="Anteprima degli avvisi" className="space-y-3">
    <p className="text-sm">{plan.items.length} avvisi per le annualità {plan.years.join(", ")}: {todo} da creare. Ogni contribuente riceve solo gli anni che deve.</p>
    <Table head={["Contribuente", "Classe", "Anni", "Totale", "Stato"]}>
      {plan.items.map((item) => <tr key={`${item.tax_code}-${item.years.join("-")}`}>
        <td>{item.name}<small className="block">{item.tax_code}</small></td>
        <td>{item.category ? CLASSES[item.category] : "Da classificare"}</td>
        <td>{item.years.join(", ")}</td>
        <td>{euro(item.total)}</td>
        <td className={item.state === "conflict" ? "text-rose-800" : ""}>{STATES[item.state]}{item.reason && <small className="block">{item.reason}</small>}</td>
      </tr>)}
    </Table>
    {plan.skipped.length > 0 && <ul aria-label="Annualità escluse" className="text-sm text-amber-800">
      {plan.skipped.map((row) => <li key={`${row.tax_code}-${row.reason}`}>{row.name}: {row.reason}</li>)}
    </ul>}
    <button type="button" className="btn-primary" disabled={busy || todo === 0} onClick={onConfirm}>Conferma: crea {todo} bozze</button>
  </section>;
}
