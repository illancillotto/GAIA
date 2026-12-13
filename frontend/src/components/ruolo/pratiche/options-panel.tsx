"use client";

import type { Istanza, MetodoInteressi } from "@/types/ruolo-pratiche";

import type { Campi, PraticaForm } from "./form";
import { Card, CheckField, METODI, TextField } from "./shared";

export function OptionsPanel({ campi, onChange }: { campi: Campi; onChange: (campi: Campi) => void }) {
  const set = (campo: keyof Campi) => (valore: string) => onChange({ ...campi, [campo]: valore });
  return <Card title="Calcolo e rate">
    <div className="grid gap-3 md:grid-cols-3">
      <TextField type="date" label="Data di calcolo" value={campi.dataCalcolo} onChange={set("dataCalcolo")} />
      <label className="text-sm text-slate-700">
        Formula degli interessi
        <select className="form-control" value={campi.metodo} onChange={(event) => onChange({ ...campi, metodo: event.target.value as MetodoInteressi })}>
          {Object.entries(METODI).map(([metodo, nome]) => <option key={metodo} value={metodo}>{nome}</option>)}
        </select>
      </label>
      <TextField label="Euribor 3M manuale (%)" hint="Vuoto: dalla serie" value={campi.euribor} onChange={set("euribor")} />
      <TextField label="Acconto (€)" value={campi.accontoImporto} onChange={set("accontoImporto")} />
      <TextField type="date" label="Data dell'acconto" value={campi.accontoData} onChange={set("accontoData")} />
      <TextField label="Spese di notifica (€)" value={campi.speseNotifica} onChange={set("speseNotifica")} />
      <TextField label="Spese postali (€)" value={campi.spesePostali} onChange={set("spesePostali")} />
      <TextField label="Numero di rate" hint="Vuoto: unica soluzione" value={campi.nRate} onChange={set("nRate")} />
      <TextField type="date" label="Scadenza prima rata" value={campi.primaRata} onChange={set("primaRata")} />
      <TextField label="Spese per rata (€)" hint="Vuoto: dai parametri" value={campi.speseRata} onChange={set("speseRata")} />
      <TextField label="Note interne" value={campi.note} onChange={set("note")} />
    </div>
    <CheckField label="Rate senza interessi" checked={campi.escludiInteressi} onChange={(escludiInteressi) => onChange({ ...campi, escludiInteressi })} />
  </Card>;
}

const CAMPI_ISTANZA: [keyof Istanza, string][] = [
  ["nome", "Nome e cognome"], ["codice_fiscale", "Codice fiscale"], ["qualita", "In qualità di"],
  ["luogo_nascita", "Luogo di nascita"], ["data_nascita", "Data di nascita"], ["residenza", "Comune di residenza"],
  ["indirizzo", "Indirizzo"], ["telefono", "Telefono"], ["email", "Email o PEC"], ["bollettino", "Numero del bollettino"],
];

export function ApplicantPanel({ istanza, onChange }: { istanza: PraticaForm["istanza"]; onChange: (istanza: PraticaForm["istanza"]) => void }) {
  return <Card title="Richiedente">
    <p className="text-sm text-slate-600">
      Se il richiedente è il contribuente basta scrivere ciò che manca o è cambiato: il resto si prende dall&apos;anagrafica, che non viene modificata.
      Se è un&apos;altra persona, indica nome e codice fiscale.
    </p>
    <div className="grid gap-3 md:grid-cols-3">
      {CAMPI_ISTANZA.map(([campo, nome]) => <TextField key={campo} label={nome} type={campo === "data_nascita" ? "date" : "text"}
        value={istanza[campo]} onChange={(valore) => onChange({ ...istanza, [campo]: valore })} />)}
    </div>
  </Card>;
}
