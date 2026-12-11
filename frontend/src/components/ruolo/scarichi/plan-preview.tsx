"use client";

import type { NoticePlan } from "@/types/ruolo-scarichi";
import { euro, Table } from "./shared";

const CLASSES = { comune: "Comune", ente: "Ente", privato: "Privato" };
const STATES = { new: "Da creare", existing: "Bozza già pronta", conflict: "Avviso diverso già attivo" };

/** What the guided procedure is about to create: nothing is stored until the confirmation. */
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
