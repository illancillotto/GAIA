"use client";

import { useState } from "react";
import { EVENT_SOURCES, type ImportBatch, type ImportRow } from "./import-client";
import { ImportForm } from "./import-forms";
import { Field, inputClass } from "./presentation";

export const REVIEW_DECISIONS: Record<string, string> = { associate: "Abbina all'atto", discard: "Scarta: non riguarda gli Atti 2023" };

type ReviewProps = { token: string; batch: ImportBatch; row: ImportRow; onSaved: () => void };

function ReviewForm({ token, batch, row, onSaved }: ReviewProps) {
  const suggestions = row.payload.suggestions ?? [];
  const [act, setAct] = useState(suggestions[0]?.act_number ?? row.payload.act_number ?? "");
  const [decision, setDecision] = useState("associate");
  const associating = decision === "associate";
  return <ImportForm token={token} path={`/${batch.id}/righe/${row.id}/abbinamento`} title="Registra decisione" onSaved={onSaved}
    body={(form) => ({ decision, act_number: associating ? act.trim() : null, fingerprint: row.fingerprint, reason: String(form.get("reason")).trim(), confirmed: form.get("confirmed") === "on" })}>
    {suggestions.length > 0 && <div className="text-sm"><p>Atti con raccomandata o nominativo simile, da controllare sul documento:</p>
      <ul className="mt-2 flex flex-wrap gap-2">{suggestions.map((item) => <li key={`${item.act_number}:${item.name}`}>
        <button type="button" className="btn-secondary" onClick={() => setAct(item.act_number)}>{item.act_number} | {item.name} | {item.tracking_code ?? "senza raccomandata"}</button></li>)}</ul></div>}
    <Field label="Decisione"><select className={inputClass} value={decision} onChange={(event) => setDecision(event.target.value)}>{Object.entries(REVIEW_DECISIONS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
    {associating && <Field label="Numero atto"><input className={inputClass} value={act} onChange={(event) => setAct(event.target.value)} placeholder="2023_0001" pattern="2023_[0-9]{4}" required /></Field>}
    <Field label="Motivo della decisione"><textarea className={inputClass} name="reason" required /></Field>
    <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="confirmed" required className="mt-1" />Ho controllato numero, destinatario e documento originale.</label>
  </ImportForm>;
}

export function ImportReview({ canEdit, ...props }: ReviewProps & { canEdit: boolean }) {
  const { batch, row } = props;
  if (row.resolution) return <div className="mt-3 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-950">
    <p>{REVIEW_DECISIONS[row.resolution.decision]} | Operatore #{row.resolution.actor_id} | {row.resolution.decided_at}</p>
    <p className="break-words">{row.resolution.reason}</p></div>;
  if (batch.status !== "confirmed") return <p className="mt-3 text-sm">Si abbina dopo la conferma dell&apos;importazione.</p>;
  return canEdit ? <div className="mt-3"><ReviewForm {...props} /></div> : null;
}

export function RetryMatches({ token, batch, onSaved }: { token: string; batch: ImportBatch; onSaved: () => void }) {
  if (batch.status !== "confirmed" || !EVENT_SOURCES.includes(batch.source)) return null;
  return <ImportForm token={token} path={`/${batch.id}/abbinamenti`} title="Riprova abbinamenti aperti" onSaved={onSaved}
    body={() => ({ confirmed: true, reason: "Nuovo tentativo dopo altre importazioni" })}>
    <p className="text-sm">Utile dopo aver importato altri atti o altre distinte. Le righe già abbinate o scartate non cambiano.</p>
  </ImportForm>;
}
