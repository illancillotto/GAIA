"use client";

import type { Pratica, Risultato, RisultatoRegistro } from "@/types/ruolo-pratiche";

import { TRIBUTI } from "./form";
import { euro, giorno, percento, Table } from "./shared";

function completo(risultato: Pratica["risultato_json"]): risultato is Risultato {
  return "righe" in risultato;
}

/** The whole calculation, or the totals alone for the pratiche of the old app. */
export function SavedResult({ pratica }: { pratica: Pratica }) {
  const risultato = pratica.risultato_json;
  if (!completo(risultato)) return <RegistryResult risultato={risultato} rateizzato={pratica.totale_rateizzato} />;
  return <ResultPanel risultato={risultato} numeri={pratica.righe.filter((riga) => riga.opzioni.selezionata).map((riga) => riga.numero_avviso)} />;
}

function RegistryResult({ risultato, rateizzato }: { risultato: RisultatoRegistro; rateizzato: Pratica["totale_rateizzato"] }) {
  return <div className="space-y-2 text-sm text-slate-700">
    <p>Totale dovuto: <strong>{euro(risultato.totale)}</strong></p>
    {risultato.n_rate > 0 && <p>{risultato.n_rate} rate da {euro(risultato.rata)}, totale rateizzato {euro(rateizzato)}</p>}
    <p>Importi del registro dell&apos;app, non ricalcolati da GAIA. Il dettaglio per avviso non è disponibile.</p>
  </div>;
}

/** `numeri` are the notice numbers of the calculated rows, in the same order. */
export function ResultPanel({ risultato, numeri }: { risultato: Risultato; numeri: (string | null)[] }) {
  return <div className="space-y-4">
    {risultato.avvisi.map((avviso) => <p key={avviso} className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{avviso}</p>)}
    <Table label="Calcolo per avviso" head={["Ruolo", "Avviso", "648", "668", "985", "Maggiorazione", "Interessi e oneri", "Totale", "Tasso", "Periodo"]}>
      {risultato.righe.map((riga, indice) => <tr key={indice}>
        <td>{riga.ruolo}</td>
        <td>{numeri[indice] ?? "—"}</td>
        {TRIBUTI.map((tributo) => <td key={tributo}>{euro(riga.residui[tributo])}</td>)}
        <td>{euro(riga.maggiorazione)}</td>
        <td>{euro(riga.interessi)}</td>
        <td><strong>{euro(riga.totale)}</strong></td>
        <td>{Number(riga.tasso) > 0 ? percento(riga.tasso) : "—"}</td>
        <td>{Number(riga.tasso) > 0 ? `${giorno(riga.inizio)} – ${giorno(riga.fine)}` : "—"}</td>
      </tr>)}
    </Table>
    <Table label="Bollettino" head={["Codice", "Voce", "Importo"]}>
      {risultato.bollettino.map((voce) => <tr key={voce.codice}><td>{voce.codice}</td><td>{voce.voce}</td><td>{euro(voce.importo)}</td></tr>)}
      <tr><td colSpan={2}><strong>Totale dovuto</strong></td><td><strong>{euro(risultato.totale)}</strong></td></tr>
    </Table>
    {risultato.euribor_calcolo && <p className="text-sm text-slate-600">
      Euribor 3M alla data di calcolo: {percento(risultato.euribor_calcolo.valore)} ({risultato.euribor_calcolo.fonte === "manuale" ? "manuale" : giorno(risultato.euribor_calcolo.data)})
    </p>}
    <Instalments rate={risultato.rateizzazione} />
  </div>;
}

function Instalments({ rate }: { rate: Risultato["rateizzazione"] }) {
  const fascia = rate.max_rate > 0 ? `Fascia di importo: fino a ${rate.max_rate} rate.` : "Importo sotto la soglia minima per la rateizzazione.";
  if (rate.piano.length === 0) return <p className="text-sm text-slate-600">{fascia}</p>;
  return <div className="space-y-2">
    <p className="text-sm text-slate-700">
      {rate.n_rate} rate da <strong>{euro(rate.rata_con_spese)}</strong>, tasso annuo {percento(rate.tasso)}, totale rateizzato <strong>{euro(rate.totale)}</strong>. {fascia}
    </p>
    <Table label="Piano delle rate" head={["N.", "Scadenza", "Capitale", "Interessi", "Spese", "Rata", "Residuo"]}>
      {rate.piano.map((rata) => <tr key={rata.numero}>
        <td>{rata.numero}</td><td>{giorno(rata.scadenza)}</td><td>{euro(rata.capitale)}</td><td>{euro(rata.interessi)}</td>
        <td>{euro(rata.spese)}</td><td>{euro(rata.rata)}</td><td>{euro(rata.residuo)}</td>
      </tr>)}
    </Table>
  </div>;
}
