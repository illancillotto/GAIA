"use client";

import type { NoticePlan } from "@/types/ruolo-scarichi";
import { euro, Table } from "./shared";

const CLASSES = { comune: "Comune", ente: "Ente", privato: "Privato" };
const STATES = { new: "Da creare", existing: "", conflict: "Avviso diverso già attivo" };

/** What is still missing: drafts to create and payers GAIA cannot prepare. The ready ones are in the list below. */
export function PlanPreview({ plan, ready, busy, onConfirm }: { plan: NoticePlan; ready: number; busy: boolean; onConfirm: () => void }) {
  const open = plan.items.filter((item) => item.state !== "existing");
  const todo = open.filter((item) => item.state === "new").length;
  return <section aria-label="Bozze da creare" className="space-y-3">
    {open.length === 0 && <p className="text-sm font-medium text-emerald-800">{ready > 0 ? `Bozze pronte: ${ready}. Non ne manca nessuna.` : "Non ci sono bozze da creare."}</p>}
    {open.length > 0 && <>
      <p className="text-sm">Per le annualità {plan.years.join(", ")} le bozze da creare sono {todo}. Ogni contribuente riceve solo gli anni che deve.</p>
      <Table head={["Contribuente", "Classe", "Anni", "Totale", "Stato"]}>
        {open.map((item) => <tr key={`${item.tax_code}-${item.years.join("-")}`}>
          <td>{item.name}<small className="block">{item.tax_code}</small></td>
          <td>{item.category ? CLASSES[item.category] : "Da classificare"}</td>
          <td>{item.years.join(", ")}</td>
          <td>{euro(item.total)}</td>
          <td className={item.state === "conflict" ? "text-rose-800" : ""}>{STATES[item.state]}{item.reason && <small className="block">{item.reason}</small>}</td>
        </tr>)}
      </Table>
    </>}
    {plan.skipped.length > 0 && <ul aria-label="Annualità escluse" className="text-sm text-amber-800">
      {plan.skipped.map((row) => <li key={`${row.tax_code}-${row.reason}`}>{row.name}: {row.reason}</li>)}
    </ul>}
    {todo > 0 && <button type="button" className="btn-primary" disabled={busy} onClick={onConfirm}>Conferma: crea {todo} bozze</button>}
  </section>;
}
