"use client";

import { useState } from "react";

import type { VerificaAccorpamentoData, VerificaDettaglio, VerificaParticellaCollegata } from "@/types/verifiche";

import { type DocumentoDaVedere, VerificaDocumentoModal } from "./VerificaDocumentoModal";
import { CERTEZZA_ACCORPAMENTO, formatMq } from "./verifica-config";

type AzioniProps = { onOpen: (particellaId: string) => void; onDocumento: (documento: DocumentoDaVedere) => void };

type Props = { token: string; dettaglio: VerificaDettaglio; onOpen: (particellaId: string) => void };

/** Particelle assorbite da questa, o particella in cui questa è confluita. Solo informazione. */
export function VerificaAccorpamento({ token, dettaglio, onOpen }: Props) {
  const [documento, setDocumento] = useState<DocumentoDaVedere | null>(null);
  const { accorpamento, confluita_in: confluita } = dettaglio;
  if (!accorpamento && !confluita) return null;
  return (
    <>
      {confluita ? (
        <Confluita item={confluita} onOpen={onOpen} soppressa={numero(dettaglio.riferimento)} onDocumento={setDocumento} />
      ) : null}
      {accorpamento ? <Assorbite dati={accorpamento} anno={dettaglio.anno} onOpen={onOpen} onDocumento={setDocumento} /> : null}
      {documento ? <VerificaDocumentoModal token={token} documento={documento} onClose={() => setDocumento(null)} /> : null}
    </>
  );
}

function numero(ref: { foglio: string; particella: string }): string {
  return `${ref.foglio}/${ref.particella}`;
}

function data(value: string): string {
  return value.split("-").reverse().join("/");
}

function parte(item: VerificaParticellaCollegata): string {
  return item.quota < 1 ? ` per il ${Math.round(item.quota * 100)}%` : "";
}

function Confluita({ item, soppressa, onOpen, onDocumento }: { item: VerificaParticellaCollegata; soppressa: string } & AzioniProps) {
  const quando = item.soppressa_dal ? ` dal ${data(item.soppressa_dal)}` : "";
  const titolo = item.certezza === "visura" ? `Soppressa${quando}, confluita` : "Probabilmente soppressa e confluita";
  return (
    <section aria-label="Particella soppressa" className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
      <p className="font-semibold">
        {`${titolo}${parte(item)} nella `}
        <ParticellaLink item={item} onOpen={onOpen} />
      </p>
      <Certezza item={item} soppressa={soppressa} onDocumento={onDocumento} />
    </section>
  );
}

function Assorbite({ dati, anno, onOpen, onDocumento }: { dati: VerificaAccorpamentoData; anno: number } & AzioniProps) {
  const numeroAssorbite = dati.assorbite.length;
  return (
    <section aria-label="Particelle assorbite" className="space-y-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-slate-900">
      <h4 className="font-semibold">{`Ha assorbito ${numeroAssorbite} ${numeroAssorbite === 1 ? "particella" : "particelle"}`}</h4>
      <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 text-xs">
        <dt>Superficie attuale sulla mappa</dt><dd className="text-right font-semibold">{formatMq(dati.superficie_attuale_mq)}</dd>
        <dt>{`Questa particella a ruolo ${anno}`}</dt><dd className="text-right">{aRuolo(dati.superficie_ruolo_mq)}</dd>
        <dt>{`Totale a ruolo ${anno} con le assorbite`}</dt><dd className="text-right font-semibold">{formatMq(dati.totale_ruolo_mq)}</dd>
      </dl>
      {dati.da_controllare ? (
        <p className="rounded-md bg-amber-100 px-2 py-1 text-xs text-amber-950">
          {`A ruolo mancano ${formatMq(dati.superficie_mancante_mq)} rispetto alla superficie attuale: è un motivo di controllo, non una prova di omissione.`}
        </p>
      ) : null}
      <ul className="max-h-64 divide-y divide-sky-100 overflow-y-auto" aria-label="Elenco delle particelle assorbite">
        {dati.assorbite.map((item) => (
          <li key={item.particella_id} className="py-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <ParticellaLink item={item} onOpen={onOpen} />
              <span className="text-xs">{`a ruolo: ${aRuolo(item.superficie_ruolo_mq)}${parte(item)}`}</span>
            </div>
            {item.soppressa_dal ? <p className="text-xs text-slate-600">{`Soppressa dal ${data(item.soppressa_dal)}`}</p> : null}
            <Certezza item={item} soppressa={numero(item.riferimento)} onDocumento={onDocumento} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function aRuolo(value: number | null): string {
  return value == null ? "nessuna superficie" : formatMq(value);
}

function ParticellaLink({ item, onOpen }: { item: VerificaParticellaCollegata; onOpen: (particellaId: string) => void }) {
  return (
    <button type="button" className="font-semibold text-emerald-800 underline" aria-label={`Apri la particella ${numero(item.riferimento)}`} onClick={() => onOpen(item.particella_id)}>
      {numero(item.riferimento)}
    </button>
  );
}

type CertezzaProps = { item: VerificaParticellaCollegata; soppressa: string; onDocumento: (documento: DocumentoDaVedere) => void };

function Certezza({ item, soppressa, onDocumento }: CertezzaProps) {
  const stile = CERTEZZA_ACCORPAMENTO[item.certezza];
  const id = item.documento_id;
  return (
    <p className="flex items-center gap-1 text-xs text-slate-700">
      <span aria-hidden="true" className="material-symbols-outlined text-[14px]">{stile.icon}</span>
      <span>{stile.label}</span>
      {id ? (
        <button type="button" className="ml-1 font-semibold text-emerald-800 underline" aria-label={`Vedi la visura della ${soppressa}`} onClick={() => onDocumento({ id, descrizione: `Visura della soppressione ${soppressa}` })}>
          Vedi la visura
        </button>
      ) : null}
    </p>
  );
}
