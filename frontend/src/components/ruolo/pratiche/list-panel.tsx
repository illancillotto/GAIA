"use client";

import { useState } from "react";

import type { PraticaSintesi } from "@/types/ruolo-pratiche";

import { Card, ErrorNote, euro, giorno, STATI, Table, TextField, useDebounced, usePratiche, type Access } from "./shared";

export const FILTRO_DELAY_MS = 300;
const LIMITE = 200;

function percorso(codice: string, stato: string): string {
  const query = new URLSearchParams();
  if (codice) query.set("codice_fiscale", codice);
  if (stato) query.set("stato", stato);
  return query.size > 0 ? `?${query}` : "";
}

export function ListPanel({ access, onOpen }: { access: Access; onOpen: (id: string) => void }) {
  const [codice, setCodice] = useState("");
  const [stato, setStato] = useState("");
  const pratiche = usePratiche<PraticaSintesi[]>(access.token, percorso(useDebounced(codice.trim(), FILTRO_DELAY_MS), stato));
  return <Card title="Pratiche salvate">
    <div className="grid gap-3 md:grid-cols-3">
      <TextField label="Codice fiscale o partita IVA" hint="Completo" value={codice} onChange={setCodice} />
      <label className="text-sm text-slate-700">
        Stato
        <select className="form-control" value={stato} onChange={(event) => setStato(event.target.value)}>
          <option value="">Tutti</option>
          {Object.entries(STATI).map(([valore, nome]) => <option key={valore} value={valore}>{nome}</option>)}
        </select>
      </label>
    </div>
    <ErrorNote error={pratiche.error} />
    {pratiche.data?.length === 0 && <p className="text-sm text-slate-600">Nessuna pratica trovata.</p>}
    {pratiche.data && pratiche.data.length > 0 && <PraticheTable pratiche={pratiche.data} onOpen={onOpen} />}
    {pratiche.data?.length === LIMITE && <p className="text-sm text-slate-600">Sono mostrate le {LIMITE} pratiche più recenti: usa i filtri per trovare le altre.</p>}
  </Card>;
}

function PraticheTable({ pratiche, onOpen }: { pratiche: PraticaSintesi[]; onOpen: (id: string) => void }) {
  return <Table label="Pratiche" head={["Contribuente", "Calcolo al", "Totale", "Rate", "Totale rateizzato", "Stato", ""]}>
    {pratiche.map((pratica) => <tr key={pratica.id}>
      <td>{pratica.intestatario}<div className="text-xs text-slate-500">{pratica.codice_fiscale}</div></td>
      <td>{giorno(pratica.data_calcolo)}</td>
      <td>{euro(pratica.totale)}</td>
      <td>{pratica.n_rate || "—"}</td>
      <td>{euro(pratica.totale_rateizzato)}</td>
      <td>{STATI[pratica.stato]}{pratica.origine === "registro_app" && <div className="text-xs text-slate-500">Dall&apos;app dell&apos;ufficio</div>}</td>
      <td><button type="button" className="btn-secondary" aria-label={`Apri la pratica di ${pratica.intestatario}`} onClick={() => onOpen(pratica.id)}>Apri</button></td>
    </tr>)}
  </Table>;
}
