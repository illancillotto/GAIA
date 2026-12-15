"use client";

import { useState } from "react";
import type { ReactNode } from "react";

import type { VerificaBozza, VerificaDettaglio } from "@/types/verifiche";

import { type DocumentoDaVedere, VerificaDocumentoModal } from "./VerificaDocumentoModal";

import { VerificaAccorpamento } from "./VerificaAccorpamento";
import { ESITO_ANNO, MOTIVAZIONI, formatEuro } from "./verifica-config";

function Campo({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rounded-lg bg-slate-50 px-3 py-2">
      <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium text-slate-900">{children}</dd>
    </div>
  );
}

function presenzaTesto(dettaglio: VerificaDettaglio): string {
  return `${ESITO_ANNO[dettaglio.presenza_anno].label} (${dettaglio.anno})`;
}

type IdentificazioneProps = { token: string; dettaglio: VerificaDettaglio; onOpen: (particellaId: string) => void };

export function StepIdentificazione({ token, dettaglio, onOpen }: IdentificazioneProps) {
  const ref = dettaglio.riferimento;
  return (
    <div className="space-y-3">
      <dl className="grid grid-cols-2 gap-2">
        <Campo label="Comune">{ref.comune ?? "dato mancante"}</Campo>
        <Campo label="Foglio / particella">{`${ref.foglio} / ${ref.particella}`}</Campo>
        <Campo label="Sezione / sub">{`${ref.sezione ?? "-"} / ${ref.subalterno ?? "-"}`}</Campo>
        <Campo label="Distretto">{dettaglio.nome_distretto ?? dettaglio.distretto ?? "fuori distretto"}</Campo>
        <Campo label="Superficie">
          {dettaglio.superficie_mq == null ? "dato mancante" : `${dettaglio.superficie_mq.toLocaleString("it-IT")} m²`}
        </Campo>
        <Campo label="Stato catastale">{dettaglio.stato_catastale}</Campo>
        <Campo label="Nel ruolo">{presenzaTesto(dettaglio)}</Campo>
        <Campo label="Utenze irrigue">{String(dettaglio.utenze)}</Campo>
      </dl>
      <VerificaAccorpamento token={token} dettaglio={dettaglio} onOpen={onOpen} />
      <Elenco titolo="Intestatari (ultima campagna)" vuoto="Nessun intestatario registrato">
        {dettaglio.intestatari.map((item) => (
          <li key={`${item.codice_fiscale}-${item.nome}`}>{`${item.nome ?? "Nome mancante"} · ${item.codice_fiscale ?? "CF mancante"}`}</li>
        ))}
      </Elenco>
      <Elenco titolo="Anomalie già note" vuoto="Nessuna anomalia aperta">
        {dettaglio.anomalie_aperte.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </Elenco>
    </div>
  );
}

function Elenco({ titolo, vuoto, children }: { titolo: string; vuoto: string; children: ReactNode[] }) {
  return (
    <section>
      <h4 className="text-xs font-semibold text-slate-700">{titolo}</h4>
      {children.length ? (
        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-slate-800">{children}</ul>
      ) : (
        <p className="mt-1 text-sm text-slate-500">{vuoto}</p>
      )}
    </section>
  );
}

export function StepStorico({ dettaglio }: { dettaglio: VerificaDettaglio }) {
  return (
    <div className="space-y-3">
      <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
        Se una particella non compare in un anno, non è una prova di omissione: serve una verifica.
      </p>
      <ol className="space-y-1" aria-label="Storico del ruolo per anno">
        {dettaglio.storico.map((item) => {
          const esito = ESITO_ANNO[item.esito];
          return (
            <li key={item.anno} className={`flex items-start gap-2 rounded-lg border px-2 py-1.5 text-sm ${esito.tone}`}>
              <span aria-hidden="true" className="material-symbols-outlined text-[18px]">{esito.icon}</span>
              <span className="w-12 shrink-0 font-semibold">{item.anno}</span>
              <span>
                <span className="font-medium">{esito.label}</span>
                <span className="block text-xs opacity-80">{item.spiegazione}</span>
              </span>
            </li>
          );
        })}
      </ol>
      {dettaglio.righe_ambigue > 0 ? (
        <p className="text-xs text-amber-800">{`${dettaglio.righe_ambigue} righe del ruolo hanno un abbinamento incerto: non sono attribuite a questa particella.`}</p>
      ) : null}
      <RigheRuolo dettaglio={dettaglio} />
    </div>
  );
}

function RigheRuolo({ dettaglio }: { dettaglio: VerificaDettaglio }) {
  if (!dettaglio.righe_ruolo.length) return null;
  return (
    <section>
      <h4 className="text-xs font-semibold text-slate-700">Righe del ruolo collegate</h4>
      <ul className="mt-1 space-y-1.5">
        {dettaglio.righe_ruolo.map((riga) => (
          <li key={riga.riga_id} className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs text-slate-700">
            <div className="font-semibold text-slate-900">{`${riga.anno} · avviso ${riga.codice_cnc ?? "-"} · ${riga.contribuente ?? "-"}`}</div>
            {riga.riferimento_diverso ? (
              <div className="text-amber-800">{`Nel ruolo: ${riga.riferimento_fonte} (identificativo diverso da oggi)`}</div>
            ) : null}
            <div>{`Importi della riga: manutenzione ${formatEuro(riga.importo_manutenzione)}, irrigazione ${formatEuro(riga.importo_irrigazione)}, istituzionale ${formatEuro(riga.importo_istituzionale)}`}</div>
            <div className="text-slate-500">{`Pagamento dell'intero avviso (non della sola particella): ${riga.stato_pagamento_avviso ?? "non noto"}`}</div>
          </li>
        ))}
      </ul>
    </section>
  );
}

type RegistrazioneProps = {
  token: string;
  dettaglio: VerificaDettaglio;
  bozza: VerificaBozza;
  setBozza: (patch: Partial<VerificaBozza>) => void;
  /** Nome dell'utente collegato: chi salva diventa l'operatore della verifica. */
  operatore: string;
  disabled: boolean;
};

const inputClass = "mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm disabled:bg-slate-100";

export function StepRegistrazione({ token, dettaglio, bozza, setBozza, operatore, disabled }: RegistrazioneProps) {
  return (
    <div className="space-y-3">
    <fieldset className="space-y-3" disabled={disabled}>
      <label className="block text-xs font-semibold text-slate-700">
        Motivo della verifica
        <select className={inputClass} value={bozza.motivazione} onChange={(event) => setBozza({ motivazione: event.target.value as VerificaBozza["motivazione"] })}>
          <option value="">Scegli un motivo</option>
          {MOTIVAZIONI.map((item) => (
            <option key={item.value} value={item.value}>{item.label}</option>
          ))}
        </select>
      </label>
      <label className="block text-xs font-semibold text-slate-700">
        Note
        <textarea className={inputClass} rows={4} maxLength={5000} value={bozza.note} onChange={(event) => setBozza({ note: event.target.value })} />
      </label>
      <div>
        <label className="block text-xs font-semibold text-slate-700">
          Operatore
          <input className={inputClass} value={operatore} readOnly disabled aria-describedby="verifica-operatore-aiuto" />
        </label>
        <p id="verifica-operatore-aiuto" className="mt-0.5 text-[11px] text-slate-500">
          Preso dal tuo accesso: chi salva risulta operatore della verifica.
        </p>
      </div>
      <DateEAttivita bozza={bozza} setBozza={setBozza} />
    </fieldset>
    <Documenti token={token} dettaglio={dettaglio} bozza={bozza} setBozza={setBozza} disabled={disabled} />
    </div>
  );
}

function DateEAttivita({ bozza, setBozza }: Pick<RegistrazioneProps, "bozza" | "setBozza">) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <label className="block text-xs font-semibold text-slate-700">
        Data del controllo
        <input type="date" className={inputClass} value={bozza.data_verifica} onChange={(event) => setBozza({ data_verifica: event.target.value })} />
      </label>
      <label className="block text-xs font-semibold text-slate-700">
        Entro il
        <input type="date" className={inputClass} value={bozza.prossima_attivita_entro} onChange={(event) => setBozza({ prossima_attivita_entro: event.target.value })} />
      </label>
      <label className="col-span-2 block text-xs font-semibold text-slate-700">
        Prossima attività
        <input className={inputClass} maxLength={300} value={bozza.prossima_attivita} onChange={(event) => setBozza({ prossima_attivita: event.target.value })} />
      </label>
    </div>
  );
}

function Documenti({ token, dettaglio, bozza, setBozza, disabled }: Omit<RegistrazioneProps, "operatore">) {
  const [aperto, setAperto] = useState<DocumentoDaVedere | null>(null);
  const toggle = (id: string) =>
    setBozza({ documento_ids: bozza.documento_ids.includes(id) ? bozza.documento_ids.filter((item) => item !== id) : [...bozza.documento_ids, id] });
  return (
    <section>
      <h4 className="text-xs font-semibold text-slate-700">Documenti già presenti in GAIA</h4>
      {dettaglio.documenti.length ? (
        <ul className="mt-1 space-y-1">
          {dettaglio.documenti.map((doc) => (
            <li key={doc.id} className="flex items-center justify-between gap-2">
              <label className="flex min-w-0 items-center gap-2 text-sm text-slate-800">
                <input type="checkbox" disabled={disabled} checked={bozza.documento_ids.includes(doc.id)} onChange={() => toggle(doc.id)} />
                <span className="truncate">{doc.descrizione}</span>
              </label>
              <button
                type="button"
                className="shrink-0 text-xs font-semibold text-emerald-800 underline"
                aria-label={`Visualizza ${doc.descrizione}`}
                onClick={() => setAperto(doc)}
              >
                Visualizza
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-sm text-slate-500">Nessuna visura per questa particella.</p>
      )}
      {aperto ? <VerificaDocumentoModal token={token} documento={aperto} onClose={() => setAperto(null)} /> : null}
    </section>
  );
}

