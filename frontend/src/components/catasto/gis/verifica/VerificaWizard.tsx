"use client";

import { useEffect, useRef, useState } from "react";

import type { VerificaAzione, VerificaDettaglio } from "@/types/verifiche";

import { STATO_STYLES, formatRiferimento } from "./verifica-config";
import { StepIdentificazione, StepRegistrazione, StepStorico } from "./VerificaWizardSteps";
import { useVerificaWizard, type VerificaWizardState } from "./use-verifica-wizard";

const PASSI = ["Identificazione", "Storico", "Registrazione", "Esito"] as const;

type Permessi = { scrittura: boolean; pratiche: boolean };

type WizardProps = {
  token: string;
  particellaId: string;
  anno: number;
  operatore: string;
  permessi: Permessi;
  onClose: () => void;
  onSaved: () => void;
  onNext: (() => void) | null;
  onGeometry: (geometry: GeoJSON.Geometry) => void;
  /** Apre la scheda di un'altra particella, come quelle di un accorpamento. */
  onOpen: (particellaId: string) => void;
};

export function VerificaWizard({ token, particellaId, anno, operatore, permessi, onClose, onSaved, onNext, onGeometry, onOpen }: WizardProps) {
  const wizard = useVerificaWizard(token, particellaId, anno, onSaved);
  const [passo, setPasso] = useState(0);
  const geometry = wizard.dettaglio?.geometria ?? null;
  const focused = useRef(false);

  useEffect(() => {
    if (geometry && !focused.current) {
      focused.current = true;
      onGeometry(geometry);
    }
  }, [geometry, onGeometry]);

  if (wizard.loadError) return <Messaggio tono="errore" testo={wizard.loadError} onClose={onClose} />;
  if (!wizard.dettaglio) return <Messaggio tono="info" testo="Caricamento della particella…" onClose={onClose} />;
  const dettaglio = wizard.dettaglio;

  return (
    <section aria-label="Scheda di verifica" className="flex min-h-0 flex-1 flex-col">
      <Intestazione titolo={formatRiferimento(dettaglio.riferimento)} wizard={wizard} onClose={onClose} />
      <Passi passo={passo} onSelect={setPasso} />
      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
        {passo === 0 ? <StepIdentificazione token={token} dettaglio={dettaglio} onOpen={onOpen} /> : null}
        {passo === 1 ? <StepStorico dettaglio={dettaglio} /> : null}
        {passo === 2 ? (
          <StepRegistrazione token={token} dettaglio={dettaglio} bozza={wizard.bozza} setBozza={wizard.setBozza} operatore={operatore} disabled={!permessi.scrittura || wizard.busy} />
        ) : null}
        {passo === 3 ? <StepEsito wizard={wizard} dettaglio={dettaglio} permessi={permessi} onNext={onNext} /> : null}
      </div>
      <Navigazione passo={passo} onSelect={setPasso} />
    </section>
  );
}

function Messaggio({ tono, testo, onClose }: { tono: "errore" | "info"; testo: string; onClose: () => void }) {
  return (
    <div className="space-y-2 p-3">
      <p role={tono === "errore" ? "alert" : "status"} className={tono === "errore" ? "text-sm text-red-700" : "text-sm text-slate-600"}>{testo}</p>
      <button type="button" className="text-sm font-semibold text-emerald-800 underline" onClick={onClose}>Torna all&apos;elenco</button>
    </div>
  );
}

function Intestazione({ titolo, wizard, onClose }: { titolo: string; wizard: VerificaWizardState; onClose: () => void }) {
  const stato = STATO_STYLES[wizard.corrente?.stato ?? "da_verificare"];
  return (
    <div className="flex items-start justify-between gap-2 border-b border-slate-200 px-3 py-2">
      <div className="min-w-0">
        <p className="truncate text-sm font-bold text-slate-900">{titolo}</p>
        <p className="mt-0.5 inline-flex items-center gap-1 text-xs font-semibold" style={{ color: stato.color }}>
          <span aria-hidden="true" className="material-symbols-outlined text-[16px]">{stato.icon}</span>
          {stato.label}
          {wizard.corrente?.assegnataria ? <span className="font-normal text-slate-500">{` · ${wizard.corrente.assegnataria}`}</span> : null}
        </p>
      </div>
      <button type="button" aria-label="Torna all'elenco" className="rounded-full p-1 text-slate-500 hover:bg-slate-100" onClick={onClose}>
        <span aria-hidden="true" className="material-symbols-outlined text-[18px]">arrow_back</span>
      </button>
    </div>
  );
}

function Passi({ passo, onSelect }: { passo: number; onSelect: (passo: number) => void }) {
  return (
    <ol className="flex gap-1 border-b border-slate-200 px-3 py-2" aria-label="Passi della verifica">
      {PASSI.map((nome, index) => (
        <li key={nome} className="flex-1">
          <button
            type="button"
            aria-current={index === passo ? "step" : undefined}
            onClick={() => onSelect(index)}
            className={`w-full rounded-md px-1 py-1 text-[11px] font-semibold ${index === passo ? "bg-emerald-700 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
          >
            {`${index + 1}. ${nome}`}
          </button>
        </li>
      ))}
    </ol>
  );
}

function Navigazione({ passo, onSelect }: { passo: number; onSelect: (passo: number) => void }) {
  return (
    <div className="flex justify-between border-t border-slate-200 px-3 py-2">
      <button type="button" className="btn-secondary text-sm" disabled={passo === 0} onClick={() => onSelect(passo - 1)}>Indietro</button>
      <button type="button" className="btn-secondary text-sm" disabled={passo === PASSI.length - 1} onClick={() => onSelect(passo + 1)}>Avanti</button>
    </div>
  );
}

const AZIONI: Array<{ azione: VerificaAzione; label: string; aiuto: string }> = [
  { azione: "salva", label: "Salva", aiuto: "Registra le modifiche senza cambiare stato" },
  { azione: "in_lavorazione", label: "Metti in lavorazione", aiuto: "Il controllo è iniziato" },
  { azione: "approfondimento", label: "Chiedi approfondimento", aiuto: "Serve un documento: indica la prossima attività" },
  { azione: "completa", label: "Segna come verificata", aiuto: "Controllo concluso: serve il motivo" },
  { azione: "non_verificabile", label: "Non verificabile", aiuto: "Dati insufficienti per concludere: serve il motivo" },
];

type EsitoProps = { wizard: VerificaWizardState; dettaglio: VerificaDettaglio; permessi: Permessi; onNext: (() => void) | null };

function StepEsito({ wizard, dettaglio, permessi, onNext }: EsitoProps) {
  return (
    <div className="space-y-3">
      <Avvisi wizard={wizard} />
      {permessi.scrittura ? (
        <div className="grid gap-2">
          {AZIONI.map((item) => (
            <button key={item.azione} type="button" disabled={wizard.busy} onClick={() => void wizard.save(item.azione)} className="rounded-lg border border-slate-300 px-3 py-2 text-left text-sm hover:bg-slate-50 disabled:opacity-50">
              <span className="block font-semibold text-slate-900">{item.label}</span>
              <span className="block text-xs text-slate-500">{item.aiuto}</span>
            </button>
          ))}
        </div>
      ) : (
        <p className="text-sm text-slate-600">Puoi consultare la verifica, ma non registrarla.</p>
      )}
      <PraticheIstruttorie wizard={wizard} dettaglio={dettaglio} permessi={permessi} />
      {onNext ? <button type="button" className="btn-primary w-full text-sm" onClick={onNext}>Vai alla particella successiva</button> : null}
      <Cronologia eventi={dettaglio.eventi} />
    </div>
  );
}

function Avvisi({ wizard }: { wizard: VerificaWizardState }) {
  return (
    <>
      {wizard.conflict ? (
        <p role="alert" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {`Un altro operatore (${wizard.conflict.aggiornata_da ?? "sconosciuto"}) ha aggiornato questa verifica. Le tue note sono conservate: controlla e salva di nuovo per confermarle.`}
        </p>
      ) : null}
      {wizard.error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{wizard.error}</p> : null}
      {wizard.saved ? (
        <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{`Salvato: ${STATO_STYLES[wizard.saved.stato].label} (versione ${wizard.saved.version}).`}</p>
      ) : null}
    </>
  );
}

function PraticheIstruttorie({ wizard, dettaglio, permessi }: Omit<EsitoProps, "onNext">) {
  if (!dettaglio.pratiche.length && !dettaglio.pratiche_apribili.length) {
    return <p className="text-xs text-slate-500">Nessuna pratica istruttoria: la particella non ha righe di ruolo collegate.</p>;
  }
  return (
    <section className="space-y-1">
      <h4 className="text-xs font-semibold text-slate-700">Pratica istruttoria</h4>
      {dettaglio.pratiche.map((pratica) => (
        <label key={pratica.id} className="flex items-center gap-2 text-sm text-slate-800">
          <input type="radio" name="pratica" disabled={!permessi.scrittura} checked={wizard.bozza.pratica_id === pratica.id} onChange={() => wizard.setBozza({ pratica_id: pratica.id })} />
          <a className="underline" href={`/ruolo/particelle?vista=cases&pratica=${pratica.id}`}>{`Pratica ${pratica.stato}`}</a>
        </label>
      ))}
      {permessi.pratiche && permessi.scrittura
        ? dettaglio.pratiche_apribili.map((item) => (
            <button key={item.indice_id} type="button" disabled={wizard.busy} className="btn-secondary w-full text-left text-xs" onClick={() => void wizard.apriPratica(item.indice_id)}>
              {`Apri pratica: ${item.etichetta}`}
            </button>
          ))
        : null}
      <p className="text-[11px] text-slate-500">Dopo aver scelto o aperto la pratica, salva per collegarla.</p>
    </section>
  );
}

function Cronologia({ eventi }: { eventi: VerificaDettaglio["eventi"] }) {
  if (!eventi.length) return null;
  return (
    <details className="text-xs text-slate-600">
      <summary className="cursor-pointer font-semibold">Cronologia delle modifiche</summary>
      <ul className="mt-1 space-y-0.5">
        {eventi.map((evento) => (
          <li key={evento.version}>{`v${evento.version} · ${evento.azione} · ${evento.autore ?? "-"} · ${evento.creato_il ? new Date(evento.creato_il).toLocaleString("it-IT") : "-"}`}</li>
        ))}
      </ul>
    </details>
  );
}
