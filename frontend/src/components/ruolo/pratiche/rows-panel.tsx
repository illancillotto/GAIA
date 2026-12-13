"use client";

import { useState } from "react";

import { daRipartire, IMPORTI, rigaNuova, TRIBUTI, type ImportoKey, type RigaForm } from "./form";
import { Card, CheckField, euro, giorno, TextField } from "./shared";

type Props = { righe: RigaForm[]; onChange: (righe: RigaForm[]) => void };

export function RowsPanel({ righe, onChange }: Props) {
  const update = (key: string, patch: Partial<RigaForm>) => onChange(righe.map((riga) => riga.key === key ? { ...riga, ...patch } : riga));
  const ader = righe.some((riga) => riga.avviso === null);
  return <Card title="Avvisi">
    <p className="text-sm text-slate-600">Gli avvisi arrivano da GAIA. Sono già scelti quelli con un residuo da pagare.</p>
    {righe.length === 0 && <p className="text-sm text-slate-600">GAIA non ha avvisi per questo contribuente.</p>}
    {righe.map((riga) => <RowEditor key={riga.key} riga={riga} onUpdate={(patch) => update(riga.key, patch)} />)}
    {ader
      ? <button type="button" className="btn-secondary" onClick={() => onChange(righe.filter((riga) => riga.avviso !== null))}>Togli riga AdE-R</button>
      : <button type="button" className="btn-secondary" onClick={() => onChange([...righe, rigaNuova(null)])}>Aggiungi riga AdE-R</button>}
  </Card>;
}

type RowProps = { riga: RigaForm; onUpdate: (patch: Partial<RigaForm>) => void };

function RowEditor({ riga, onUpdate }: RowProps) {
  const [aperta, setAperta] = useState(false);
  const { avviso } = riga;
  const titolo = avviso ? `Ruolo ${avviso.ruolo} · avviso ${avviso.numero}` : "Cartelle AdE-R";
  return <article aria-label={titolo} className="space-y-3 rounded-2xl border border-slate-200 p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <CheckField label={titolo} checked={riga.inclusa} onChange={(inclusa) => onUpdate({ inclusa })} />
      {riga.inclusa && <button type="button" className="btn-secondary" aria-expanded={aperta} onClick={() => setAperta(!aperta)}>Opzioni</button>}
    </div>
    {avviso && <NoticeFigures riga={riga} avviso={avviso} />}
    {riga.inclusa && <Amounts riga={riga} onUpdate={onUpdate} />}
    {riga.inclusa && aperta && <RowOptions riga={riga} onUpdate={onUpdate} />}
  </article>;
}

function NoticeFigures({ riga, avviso }: { riga: RigaForm; avviso: NonNullable<RigaForm["avviso"]> }) {
  const voci: [string, string | number][] = [["Carico", avviso.carico], ["Sgravio", avviso.sgravio], ["Riscosso", avviso.riscosso], ["Residuo", avviso.residuo]];
  return <>
    <p className="text-sm text-slate-600">
      {voci.map(([nome, valore]) => `${nome} ${euro(valore)}`).join(" · ")} · Scadenza {giorno(avviso.data_scadenza)}
    </p>
    {riga.inclusa && Number(avviso.riscosso) > 0 && <p className="text-sm text-amber-700">
      Risultano già riscossi {euro(avviso.riscosso)}, ma il calcolo parte dall&apos;intero carico. {avviso.tipo === "ruolo"
        ? "Indica il pagamento come acconto: copre prima il ruolo più vecchio, quindi nelle Opzioni degli altri avvisi togli «Acconto su»."
        : "L'acconto non vale per questi avvisi: togli il pagato dagli importi e scrivi il motivo."}
    </p>}
    {riga.inclusa && avviso.rimborso_presente && <p className="text-sm text-amber-700">inCASS segnala un rimborso senza l&apos;importo: se riguarda la pratica, scrivilo a mano.</p>}
  </>;
}

function Amounts({ riga, onUpdate }: RowProps) {
  const mancanti = riga.avviso ? daRipartire(riga.avviso) : [];
  const facoltativa = riga.avviso !== null && mancanti.length === 0;
  const set = (key: ImportoKey) => (value: string) => onUpdate({ importi: { ...riga.importi, [key]: value } });
  return <div className="space-y-3">
    {facoltativa && <CheckField label="Correggi gli importi a mano" checked={riga.manuale}
      onChange={(manuale) => onUpdate(manuale ? { manuale } : { manuale, motivo: "", importi: rigaNuova(riga.avviso).importi })} />}
    {mancanti.length > 0 && <p className="text-sm text-amber-700">GAIA ha solo il totale: ripartisci fra i tributi {mancanti.join(" e ")}.</p>}
    {riga.manuale && <div className="grid gap-3 md:grid-cols-4">
      {(Object.keys(IMPORTI) as ImportoKey[]).map((key) => <TextField key={key} label={IMPORTI[key]} value={riga.importi[key]} onChange={set(key)} />)}
      {riga.avviso && <div className="md:col-span-4">
        <TextField label="Motivo" hint="Obbligatorio se gli importi sono diversi da GAIA" value={riga.motivo} onChange={(motivo) => onUpdate({ motivo })} />
      </div>}
    </div>}
  </div>;
}

function RowOptions({ riga, onUpdate }: RowProps) {
  const toggle = (tributo: (typeof TRIBUTI)[number]) => (incluso: boolean) =>
    onUpdate({ accontoSu: TRIBUTI.filter((voce) => voce === tributo ? incluso : riga.accontoSu.includes(voce)) });
  return <div className="space-y-3 rounded-xl bg-slate-50 p-3">
    <div className="flex flex-wrap gap-4">
      <CheckField label="Maggiorazione" checked={riga.maggiorazione} onChange={(maggiorazione) => onUpdate({ maggiorazione })} />
      <CheckField label="Interessi" checked={riga.interessi} onChange={(interessi) => onUpdate({ interessi })} />
      {riga.avviso?.tipo === "ruolo" && TRIBUTI.map((tributo) => <CheckField key={tributo} label={`Acconto su ${tributo}`} checked={riga.accontoSu.includes(tributo)} onChange={toggle(tributo)} />)}
    </div>
    <div className="grid gap-3 md:grid-cols-3">
      <TextField type="date" label="Interessi dal" value={riga.dataInizio} onChange={(dataInizio) => onUpdate({ dataInizio })} />
      <TextField type="date" label="Interessi al" value={riga.dataFine} onChange={(dataFine) => onUpdate({ dataFine })} />
      <TextField label="Data e modalità di notifica" value={riga.notifica} onChange={(notifica) => onUpdate({ notifica })} />
    </div>
  </div>;
}
