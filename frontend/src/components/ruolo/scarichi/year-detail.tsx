"use client";

import { useState } from "react";

import { sendScarichi } from "@/lib/ruolo-scarichi-api";
import type { ScarichiYearDetail } from "@/types/ruolo-scarichi";
import { AreasPanel } from "./areas-panel";
import { AttachmentsPanel } from "./attachments-panel";
import { ImportPanel } from "./import-panel";
import { AuditPanel, IndexesPanel, PayersPanel } from "./registry-panels";
import { RecipientsPanel } from "./recipients-panel";
import { RunsPanel } from "./runs-panel";
import { Card, ErrorNote, FieldsForm, ReasonButton, useCommand, useResource, type Access } from "./shared";

const VIEWS = { dati: "Dati e atti", import: "Importazione", superfici: "Superfici", contribuenti: "Contribuenti", indici: "Bacini e indici", riparti: "Riparti", invii: "Invii", storico: "Storico" };
type View = keyof typeof VIEWS;

export type DetailProps = { access: Access; detail: ScarichiYearDetail; revision: number; onChange: () => void };

const PANELS: Record<View, (props: DetailProps) => JSX.Element> = {
  dati: DataPanel, import: ImportPanel, superfici: AreasPanel, contribuenti: PayersPanel, indici: IndexesPanel, riparti: RunsPanel, invii: InviiPanel, storico: AuditPanel,
};

export function YearDetail({ access, year, revision, onChange }: { access: Access; year: number; revision: number; onChange: () => void }) {
  const [view, setView] = useState<View>("dati");
  const { data: detail, error } = useResource<ScarichiYearDetail>(access.token, `/years/${year}`, revision);
  if (!detail) return error ? <ErrorNote error={error} /> : <p role="status">Caricamento {year}...</p>;
  const props = { access, detail, revision, onChange };
  const Panel = PANELS[view];
  return <div className="space-y-4">
    <div role="tablist" aria-label={`Dettaglio ${year}`} className="flex flex-wrap gap-2">
      {(Object.keys(VIEWS) as View[]).map((key) => <button key={key} type="button" role="tab" aria-selected={view === key} className={view === key ? "btn-primary" : "btn-secondary"} onClick={() => setView(key)}>{VIEWS[key]}</button>)}
    </div>
    <Panel {...props} />
  </div>;
}

function InviiPanel(props: DetailProps) {
  return <>
    <p className="text-sm text-slate-600">Qui si preparano allegati e destinatari. PEC e raccomandate si preparano dalla scheda Avvisi, solo per avvisi definitivi e protocollati.</p>
    <AttachmentsPanel {...props} />
    <RecipientsPanel {...props} />
  </>;
}

const PLACEHOLDERS = "segnaposto: {nome}, {codice_fiscale}, {anni}, {totale}, {numero_avviso}; {firma} su una riga separa la firma";

/** Amount, act and the office texts: one notice text per kind of recipient. */
function yearFields(detail: ScarichiYearDetail) {
  return [
    { name: "amount", label: "Importo da ripartire (€, senza separatore delle migliaia)", value: detail.amount },
    { name: "amount_source", label: "Fonte dell'importo", value: detail.amount_source },
    { name: "act_reference", label: "Atto di riferimento", value: detail.act_reference },
    { name: "reason", label: "Motivo della modifica", required: true },
    { name: "notice_text", label: `Testo dell'avviso per i Comuni, validato dall'ufficio (${PLACEHOLDERS})`, value: detail.notice_text, multiline: true },
    { name: "notice_text_ente", label: "Testo dell'avviso per gli altri enti pubblici (stessi segnaposto)", value: detail.notice_text_ente, multiline: true },
    { name: "notice_text_privato", label: "Testo dell'avviso per i privati, persone e imprese (stessi segnaposto)", value: detail.notice_text_privato, multiline: true },
    { name: "payment_text", label: "Modalità di pagamento e scadenza (stessi segnaposto)", value: detail.payment_text, multiline: true },
  ];
}

function DataPanel({ access, detail, onChange }: DetailProps) {
  const command = useCommand(onChange);
  const path = `/years/${detail.year}`;
  const send = (method: "POST" | "PUT" | "PATCH", suffix: string, body: unknown) => void command.run(() => sendScarichi(access.token, method, `${path}${suffix}`, body));
  return <Card title={`Dati e atti ${detail.year}`}>
    <ErrorNote error={command.error} />
    <p className="text-sm text-slate-600">{detail.notices_cleared ? `Avvisi autorizzati: ${detail.clearance_note}` : "Avvisi non autorizzati: si possono preparare solo bozze."}</p>
    {!access.canApprove && <dl className="text-sm"><dt>Atto di riferimento</dt><dd>{detail.act_reference ?? "Non indicato"}</dd><dt>Fonte dell&apos;importo</dt><dd>{detail.amount_source ?? "Non indicata"}</dd></dl>}
    {access.canApprove && <>
      <FieldsForm key={JSON.stringify(yearFields(detail).map((field) => field.value))} label="Salva dati annualità" busy={command.busy} onSubmit={(values) => send("PATCH", "", { ...values, amount: values.amount && values.amount.replace(",", ".") })} fields={yearFields(detail)} />
      <div className="flex flex-wrap gap-2">
        <ReasonButton label="Segna dati verificati" busy={command.busy || detail.unverified === 0} onConfirm={(reason) => send("POST", "/verify", { reason })} />
        <ReasonButton label={detail.notices_cleared ? "Revoca autorizzazione avvisi" : "Autorizza avvisi"} prompt="Atto o nota dell'ufficio" busy={command.busy} onConfirm={(note) => send("PUT", "/clearance", { cleared: !detail.notices_cleared, note })} />
        <ReasonButton label={detail.closed ? "Riapri annualità" : "Chiudi annualità"} busy={command.busy} onConfirm={(reason) => send("PATCH", "", { closed: !detail.closed, reason })} />
      </div>
    </>}
    {access.canManage && <CopyForm busy={command.busy} onCopy={(body) => send("POST", "/copy", body)} />}
  </Card>;
}

const PARTS = { indexes: "Indici", areas: "Superfici", payers: "Contribuenti" };

function CopyForm({ busy, onCopy }: { busy: boolean; onCopy: (body: { source_year: number; parts: string[] }) => void }) {
  const [parts, setParts] = useState<string[]>(Object.keys(PARTS));
  return <fieldset className="space-y-2 rounded-xl border border-slate-200 p-4">
    <legend className="px-1 text-sm font-medium">Copia da un&apos;altra annualità</legend>
    <p className="text-xs text-slate-500">Importi, atti, sospensioni e verifiche non si ereditano.</p>
    <div className="flex gap-4 text-sm">{Object.entries(PARTS).map(([key, label]) => <label key={key}><input type="checkbox" checked={parts.includes(key)} onChange={() => setParts(parts.includes(key) ? parts.filter((part) => part !== key) : [...parts, key])} /> {label}</label>)}</div>
    <FieldsForm label="Copia dati" busy={busy || parts.length === 0} fields={[{ name: "source_year", label: "Anno di origine", required: true }]} onSubmit={(values) => onCopy({ source_year: Number(values.source_year), parts })} />
  </fieldset>;
}
