"use client";

import { useState } from "react";

import { downloadDocumento, sendPratiche } from "@/lib/ruolo-pratiche-api";
import type { EventoPratica, Pratica, TipoDocumento } from "@/types/ruolo-pratiche";

import { EditPratica } from "./editor";
import { SavedResult } from "./result-panel";
import { Card, ErrorNote, euro, giorno, METODI, ReasonButton, STATI, Table, useCommand, usePratiche, type Access, type Command } from "./shared";

const DOCUMENTI: Record<TipoDocumento, string> = { istanza: "Istanza di rateizzazione", ricevuta: "Ricevuta di consegna", riepilogo: "Riepilogo del calcolo" };

export function PraticaDetail({ access, id, onClose }: { access: Access; id: string; onClose: () => void }) {
  const [revision, setRevision] = useState(0);
  const [editing, setEditing] = useState(false);
  const { data: pratica, error } = usePratiche<Pratica>(access.token, `/${id}`, revision);
  const refresh = () => setRevision((value) => value + 1);
  const command = useCommand(refresh);
  if (!pratica) return error ? <ErrorNote error={error} /> : <p role="status">Caricamento pratica...</p>;
  if (editing) return <EditPratica access={access} pratica={pratica} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); refresh(); }} />;
  return <div className="space-y-6">
    <button type="button" className="btn-secondary" onClick={onClose}>Torna all&apos;elenco</button>
    <Card title={pratica.intestatario ?? "Pratica"}>
      <Summary pratica={pratica} />
      <ErrorNote error={command.error} />
      <div className="flex flex-wrap gap-2">
        <Documents token={access.token} pratica={pratica} />
        <StateActions access={access} pratica={pratica} command={command} onEdit={() => setEditing(true)} />
        <button type="button" className="btn-secondary" onClick={refresh}>Aggiorna</button>
      </div>
    </Card>
    <Card title="Calcolo"><SavedResult pratica={pratica} /></Card>
    <RowsTable pratica={pratica} />
    <History token={access.token} id={id} revision={revision} />
  </div>;
}

function Summary({ pratica }: { pratica: Pratica }) {
  return <div className="space-y-1 text-sm text-slate-700">
    <p>{pratica.codice_fiscale} · {STATI[pratica.stato]} · calcolo al {giorno(pratica.data_calcolo)} · totale <strong>{euro(pratica.totale)}</strong></p>
    <p>Interessi: {METODI[pratica.metodo_interessi]}</p>
    {pratica.note && <p>Note: {pratica.note}</p>}
    {pratica.motivo_annullamento && <p>Annullata: {pratica.motivo_annullamento}</p>}
  </div>;
}

function Documents({ token, pratica }: { token: string; pratica: Pratica }) {
  const command = useCommand(() => undefined);
  if (pratica.origine === "registro_app") return <p className="text-sm text-slate-600">Vale il documento già consegnato dall&apos;app: GAIA non lo ristampa.</p>;
  const scarica = (tipo: TipoDocumento) => command.run(() => downloadDocumento(token, pratica.id, tipo, `${tipo}_${pratica.codice_fiscale ?? "pratica"}_${pratica.data_calcolo}.pdf`));
  return <>
    {(Object.keys(DOCUMENTI) as TipoDocumento[]).map((tipo) => <button key={tipo} type="button" className="btn-secondary" disabled={command.busy} onClick={() => void scarica(tipo)}>{DOCUMENTI[tipo]}</button>)}
    <ErrorNote error={command.error} />
  </>;
}

type ActionsProps = { access: Access; pratica: Pratica; command: Command; onEdit: () => void };

function StateActions({ access, pratica, command, onEdit }: ActionsProps) {
  const [confirming, setConfirming] = useState(false);
  const { id, stato, versione } = pratica;
  const send = (verbo: string, body: object) => void command.run(() => sendPratiche(access.token, "POST", `/${id}/${verbo}`, { versione, ...body }));
  if (!access.canManage || stato === "annullata") return null;
  if (stato === "confermata") return access.canAdmin ? <ReasonButton label="Annulla pratica" prompt="Motivo" busy={command.busy} onConfirm={(motivo) => send("annulla", { motivo })} /> : null;
  return <>
    <button type="button" className="btn-secondary" disabled={command.busy} onClick={onEdit}>Modifica</button>
    {confirming
      ? <button type="button" className="btn-primary" disabled={command.busy} onClick={() => { setConfirming(false); send("conferma", {}); }}>Conferma: non si potrà più modificare</button>
      : <button type="button" className="btn-primary" disabled={command.busy} onClick={() => setConfirming(true)}>Conferma pratica</button>}
    <ReasonButton label="Annulla pratica" prompt="Motivo" busy={command.busy} onConfirm={(motivo) => send("annulla", { motivo })} />
  </>;
}

function RowsTable({ pratica }: { pratica: Pratica }) {
  return <Card title="Avvisi della pratica">
    <Table label="Avvisi della pratica" head={["Ruolo", "Avviso", "Importi", "Motivo", "Notifica"]}>
      {pratica.righe.map((riga, indice) => <tr key={indice}>
        <td>{riga.ruolo}</td>
        <td>{riga.numero_avviso ?? "—"}{riga.avviso_id === null && riga.tipo !== "ader" && <div className="text-xs text-amber-700">Non collegato a GAIA</div>}</td>
        <td>{riga.importi_manuali ? "Scritti a mano" : "Da GAIA"}</td>
        <td>{riga.motivo ?? "—"}</td>
        <td>{riga.opzioni.notifica ?? "—"}</td>
      </tr>)}
    </Table>
  </Card>;
}

function History({ token, id, revision }: { token: string; id: string; revision: number }) {
  const eventi = usePratiche<EventoPratica[]>(token, `/${id}/eventi`, revision);
  return <Card title="Storico">
    <ErrorNote error={eventi.error} />
    <ul className="space-y-1 text-sm text-slate-700">
      {eventi.data?.map((evento) => <li key={evento.versione}>{new Date(evento.created_at).toLocaleString("it-IT")} · {evento.tipo}</li>)}
    </ul>
  </Card>;
}
