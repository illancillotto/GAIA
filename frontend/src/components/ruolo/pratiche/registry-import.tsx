"use client";

import { useState, type ChangeEvent } from "react";

import { sendPratiche } from "@/lib/ruolo-pratiche-api";
import type { DifferenzaRiga, EsitoRegistro } from "@/types/ruolo-pratiche";

import { leggiPratiche } from "./legacy-files";
import { Card, ErrorNote, ESITI, euro, Table, useCommand } from "./shared";

const MOTIVI: Record<string, string> = {
  avviso_senza_numero: "senza numero di avviso", avviso_non_trovato: "avviso assente in GAIA",
  avviso_di_altro_soggetto: "avviso di un altro contribuente", importi_diversi: "importi diversi da GAIA",
};

/** The real import is offered only after a trial run on the same files. */
export function RegistryImport({ token }: { token: string }) {
  const command = useCommand(() => undefined);
  const [files, setFiles] = useState<File[]>([]);
  const [esito, setEsito] = useState<EsitoRegistro | null>(null);
  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    setFiles(Array.from(event.target.files ?? []));
    setEsito(null);
  };
  const importa = (prova: boolean) => void command.run(async () =>
    setEsito(await sendPratiche<EsitoRegistro>(token, "POST", "/import-registro", { prova, pratiche: await leggiPratiche(files) })));
  return <Card title="Import delle pratiche dell'app">
    <p className="text-sm text-slate-600">Scegli i file pratica_*.json della cartella registro. La prova non salva nulla; le pratiche già importate non si ripetono.</p>
    <label className="text-sm text-slate-700">File delle pratiche<input type="file" multiple accept=".json" onChange={choose} className="form-control" /></label>
    <div className="flex flex-wrap gap-2">
      <button type="button" className="btn-secondary" disabled={command.busy || files.length === 0} onClick={() => importa(true)}>Prova senza salvare</button>
      {esito?.prova && <button type="button" className="btn-primary" disabled={command.busy} onClick={() => importa(false)}>Importa davvero</button>}
    </div>
    <ErrorNote error={command.error} />
    {esito && <Outcome esito={esito} />}
  </Card>;
}

function differenza({ ruolo, avviso, motivo }: DifferenzaRiga): string {
  return `${ruolo}${avviso ? ` (${avviso})` : ""}: ${MOTIVI[motivo] ?? motivo}`;
}

function Outcome({ esito }: { esito: EsitoRegistro }) {
  const importate = esito.pratiche.filter((pratica) => pratica.esito === "importata").length;
  return <div className="space-y-3">
    <p role="status" className="text-sm font-medium text-slate-800">
      {esito.prova ? `Prova: ${importate} pratiche su ${esito.pratiche.length} si possono importare.` : `Importate ${importate} pratiche su ${esito.pratiche.length}.`}
    </p>
    <Table label="Esito dell'import" head={["Pratica", "Esito", "Totale", "Ricalcolo", "Da rivedere"]}>
      {esito.pratiche.map((pratica) => <tr key={pratica.legacy_id}>
        <td>{pratica.legacy_id}</td><td>{ESITI[pratica.esito]}</td><td>{euro(pratica.totale)}</td><td>{euro(pratica.totale_ricalcolato)}</td>
        <td>{pratica.differenze.length === 0 ? "—" : pratica.differenze.map(differenza).join("; ")}</td>
      </tr>)}
    </Table>
  </div>;
}
