"use client";

import type { DraftLineOut, DraftOut, PartitaOut } from "@/types/ruolo-crea-avviso";

import { decimal, euro, Table } from "./shared";
import { parcelLabel } from "./state";

function Amount({ final, calc }: { final: DraftLineOut["importo_0648"]; calc: DraftLineOut["calc_0648"] }) {
  if (Number(final) === Number(calc)) return <>{euro(final)}</>;
  return <span title={`Calcolato ${euro(calc)}`}><strong>{euro(final)}</strong> <span className="text-xs text-slate-500">(calc. {euro(calc)})</span></span>;
}

function LineRow({ line }: { line: DraftLineOut }) {
  return <tr>
    <td>{parcelLabel(line)}{line.motivazione ? <div className="text-xs text-slate-500">{line.motivazione}</div> : null}</td>
    <td>{decimal(line.sup_irrigabile_mq)}{line.superficie_source === "operatore" ? " (operatore)" : ""}</td>
    <td>{decimal(line.indice_spese_fisse, 4)}{line.indice_source === "operatore" ? " (operatore)" : ""}</td>
    <td>{decimal(line.imponibile)}</td>
    <td><Amount final={line.importo_0648} calc={line.calc_0648} />{line.esente_0648 ? " esente" : ""}</td>
    <td><Amount final={line.importo_0985} calc={line.calc_0985} /></td>
    <td>{euro(line.importo_0668)}</td>
  </tr>;
}

function PartitaRows({ partita }: { partita: PartitaOut }) {
  return <>
    <tr className="bg-slate-50 font-semibold">
      <td colSpan={4}>Partita {partita.codice_partita} — {partita.comune_nome}</td>
      <td>{euro(partita.importo_0648)}</td>
      <td>{euro(partita.importo_0985)}</td>
      <td>{euro(partita.importo_0668)}</td>
    </tr>
    {partita.lines.map((line) => <LineRow key={line.cat_particella_id} line={line} />)}
  </>;
}

/** Partite, lines and totals of a calculated draft. */
export function PreviewTable({ draft }: { draft: DraftOut }) {
  return <div className="space-y-3">
    <Table label="Calcolo importi" head={["Particella", "Sup. irrigabile mq", "Indice", "Imponibile", "0648", "0985", "0668"]}>
      {draft.partite.map((partita) => <PartitaRows key={partita.codice_partita} partita={partita} />)}
    </Table>
    <dl className="grid gap-2 text-sm md:grid-cols-4">
      <div><dt className="text-slate-500">Totale 0648</dt><dd>{euro(draft.totale_0648)}</dd></div>
      <div><dt className="text-slate-500">Totale 0985</dt><dd>{euro(draft.totale_0985)}</dd></div>
      <div><dt className="text-slate-500">Totale 0668</dt><dd>{euro(draft.totale_0668)}</dd></div>
      <div><dt className="text-slate-500">Totale avviso</dt><dd className="text-lg font-semibold">{euro(draft.totale)}</dd></div>
    </dl>
  </div>;
}
