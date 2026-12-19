"use client";

import { useState, type FormEvent } from "react";

import type { VerificaElenco, VerificaFiltri, VerificaOperatore, VerificaRiepilogo, VerificaStatoKey } from "@/types/verifiche";

import { STATI, STATO_STYLES, formatMq, formatRiferimento, type StatoColors } from "./verifica-config";

const ANNI = Array.from({ length: 15 }, (_, index) => 2025 - index);
const fieldClass = "mt-0.5 w-full rounded-md border border-slate-300 px-2 py-1 text-sm";

type FiltriProps = { filtri: VerificaFiltri; operatori: VerificaOperatore[]; onApply: (filtri: VerificaFiltri) => void };

export function VerificaFiltriForm({ filtri, operatori, onApply }: FiltriProps) {
  const [bozza, setBozza] = useState(filtri);
  const set = (patch: Partial<VerificaFiltri>) => setBozza((current) => ({ ...current, ...patch }));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onApply(bozza);
  };
  return (
    <form onSubmit={submit} className="grid grid-cols-2 gap-x-2 gap-y-1.5 text-xs font-semibold text-slate-700" aria-label="Filtri della verifica">
      <label>Distretto<input className={fieldClass} value={bozza.distretto} onChange={(event) => set({ distretto: event.target.value })} /></label>
      <label>Comune<input className={fieldClass} value={bozza.comune} onChange={(event) => set({ comune: event.target.value })} /></label>
      <label>Foglio<input className={fieldClass} value={bozza.foglio} onChange={(event) => set({ foglio: event.target.value })} /></label>
      <label>Particella<input className={fieldClass} value={bozza.particella} onChange={(event) => set({ particella: event.target.value })} /></label>
      <label>
        Annualità
        <select className={fieldClass} value={bozza.anno} onChange={(event) => set({ anno: Number(event.target.value) })}>
          {ANNI.map((anno) => <option key={anno} value={anno}>{anno}</option>)}
        </select>
      </label>
      <label>
        Stato
        <select className={fieldClass} value={bozza.stato} onChange={(event) => set({ stato: event.target.value as VerificaFiltri["stato"] })}>
          <option value="">Tutti</option>
          {STATI.map((stato) => <option key={stato} value={stato}>{STATO_STYLES[stato].label}</option>)}
        </select>
      </label>
      <label className="col-span-2">
        Operatore
        <select className={fieldClass} value={bozza.assegnataria_id} onChange={(event) => set({ assegnataria_id: event.target.value })}>
          <option value="">Tutti</option>
          {operatori.map((item) => <option key={item.id} value={String(item.id)}>{item.nome}</option>)}
        </select>
      </label>
      <label className="col-span-2 flex items-center gap-2">
        <input type="checkbox" checked={bozza.accorpamenti} onChange={(event) => set({ accorpamenti: event.target.checked })} />
        Accorpamenti da controllare
      </label>
      <button type="submit" className="btn-primary col-span-2 mt-1 text-sm">Cerca</button>
    </form>
  );
}

export function VerificaContatori({ riepilogo }: { riepilogo: VerificaRiepilogo | null }) {
  if (!riepilogo) return null;
  const items: Array<[string, number]> = [
    ["Totale", riepilogo.totale],
    ["Da verificare", riepilogo.da_verificare],
    ["In corso", riepilogo.in_lavorazione + riepilogo.attesa_documenti],
    ["Completate", riepilogo.verificata + riepilogo.non_verificabile],
    ["Pratiche in attesa", riepilogo.pratiche_in_attesa],
  ];
  return (
    <div aria-label="Avanzamento">
      <dl className="grid grid-cols-5 gap-1 text-center">
        {items.map(([label, value]) => (
          <div key={label} className="rounded-md bg-slate-50 px-1 py-1">
            <dt className="text-[9px] font-semibold uppercase leading-tight text-slate-500">{label}</dt>
            <dd className="text-sm font-bold text-slate-900">{value.toLocaleString("it-IT")}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-label="Percentuale completata" aria-valuenow={riepilogo.avanzamento_pct} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full bg-emerald-600" style={{ width: `${riepilogo.avanzamento_pct}%` }} />
      </div>
      <p className="mt-0.5 text-right text-[11px] text-slate-600">{`${riepilogo.avanzamento_pct.toLocaleString("it-IT")}% completato`}</p>
    </div>
  );
}

type LegendaProps = {
  colors: StatoColors;
  onColor: (stato: VerificaStatoKey, color: string) => void;
  visible: boolean;
  onVisible: (visible: boolean) => void;
};

export function VerificaLegenda({ colors, onColor, visible, onVisible }: LegendaProps) {
  return (
    <details className="text-xs text-slate-700">
      <summary className="cursor-pointer font-semibold">Legenda e colori della mappa</summary>
      <label className="mt-1 flex items-center gap-2">
        <input type="checkbox" checked={visible} onChange={(event) => onVisible(event.target.checked)} />
        Mostra i colori della verifica sulla mappa
      </label>
      <ul className="mt-1 space-y-1">
        {STATI.map((stato) => (
          <li key={stato} className="flex items-center gap-2">
            <input type="color" aria-label={`Colore per ${STATO_STYLES[stato].label}`} value={colors[stato]} onChange={(event) => onColor(stato, event.target.value)} className="h-5 w-6 cursor-pointer rounded border-0 p-0" />
            <span aria-hidden="true" className="material-symbols-outlined text-[16px]" style={{ color: colors[stato] }}>{STATO_STYLES[stato].icon}</span>
            <span className="font-semibold">{STATO_STYLES[stato].label}</span>
            <span className="text-slate-500">{STATO_STYLES[stato].descrizione}</span>
          </li>
        ))}
      </ul>
      <p className="mt-1 text-[11px] text-slate-500">Lo stato indica solo l&apos;avanzamento del controllo, non la situazione tributaria.</p>
    </details>
  );
}

type ElencoProps = { elenco: VerificaElenco | null; page: number; onPage: (page: number) => void; onOpen: (id: string) => void };

export function VerificaElencoParticelle({ elenco, page, onPage, onOpen }: ElencoProps) {
  if (!elenco) return null;
  if (!elenco.items.length) {
    return (
      <p className="text-sm text-slate-600">
        {elenco.perimetro_richiesto ? "Nessuna particella per questi filtri." : "Scegli un distretto o un comune per vedere le particelle da verificare."}
      </p>
    );
  }
  const pages = Math.max(1, Math.ceil(elenco.total / elenco.page_size));
  return (
    <div>
      <ul className="divide-y divide-slate-100" aria-label="Particelle da verificare">
        {elenco.items.map((riga) => {
          const style = STATO_STYLES[riga.stato];
          return (
            <li key={riga.particella_id}>
              <button type="button" className="flex w-full items-center gap-2 px-1 py-1.5 text-left hover:bg-slate-50" onClick={() => onOpen(riga.particella_id)}>
                <span aria-hidden="true" className="material-symbols-outlined text-[18px]" style={{ color: style.color }}>{style.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-slate-900">{formatRiferimento(riga.riferimento)}</span>
                  <span className="block truncate text-[11px] text-slate-500">{`${style.label}${riga.assegnataria ? ` · ${riga.assegnataria}` : ""}`}</span>
                  {riga.accorpamento ? <span className="block truncate text-[11px] font-semibold text-amber-800">{`Assorbite: ${riga.accorpamento.assorbite} · a ruolo mancano ${formatMq(riga.accorpamento.superficie_mancante_mq)}`}</span> : null}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="mt-1 flex items-center justify-between text-xs text-slate-600">
        <button type="button" className="underline disabled:no-underline disabled:opacity-40" disabled={page <= 1} onClick={() => onPage(page - 1)}>Precedenti</button>
        <span>{`Pagina ${page} di ${pages} · ${elenco.total.toLocaleString("it-IT")} particelle`}</span>
        <button type="button" className="underline disabled:no-underline disabled:opacity-40" disabled={page >= pages} onClick={() => onPage(page + 1)}>Successive</button>
      </div>
    </div>
  );
}
