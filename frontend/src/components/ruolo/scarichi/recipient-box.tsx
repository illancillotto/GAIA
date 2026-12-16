"use client";

import { useState, type FormEvent } from "react";

import { sendScarichi } from "@/lib/ruolo-scarichi-api";
import type { ScarichiRecipient } from "@/types/ruolo-scarichi";
import { ReasonButton, type Command } from "./shared";

type Props = { row: ScarichiRecipient; token: string; canApprove: boolean; command: Command };

/** «Riquadro avviso»: the lines the office writes for the recipient box of the notice. */
export function RecipientBoxCell({ row, token, canApprove, command }: Props) {
  const [editing, setEditing] = useState(false);
  const box = row.recipient_box ?? null;
  const save = (body: { text: string; reason: string }) => void command.run(async () => {
    await sendScarichi(token, "PUT", `/recipients/${row.tax_code}/box`, body);
    setEditing(false);
  });
  const revoke = (id: string, reason: string) => void command.run(() => sendScarichi(token, "DELETE", `/recipient-boxes/${id}`, { reason }));
  return <td>
    {box ? <pre className="whitespace-pre-wrap font-sans text-xs">{box.text}</pre> : <small className="block text-slate-500">Dalla scheda</small>}
    {canApprove && !editing && <div className="mt-1 flex flex-wrap gap-2">
      <button type="button" className="btn-secondary" disabled={command.busy} onClick={() => setEditing(true)}>{box ? "Modifica riquadro" : "Scrivi riquadro"}</button>
      {box && <ReasonButton label="Ritira riquadro" busy={command.busy} onConfirm={(reason) => revoke(box.id, reason)} />}
    </div>}
    {editing && <RecipientBoxForm row={row} busy={command.busy} onSave={save} onCancel={() => setEditing(false)} />}
  </td>;
}

type FormProps = { row: ScarichiRecipient; busy: boolean; onSave: (body: { text: string; reason: string }) => void; onCancel: () => void };

function RecipientBoxForm({ row, busy, onSave, onCancel }: FormProps) {
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    onSave({ text: String(data.get("text")), reason: String(data.get("reason")).trim() });
  };
  return <form aria-label={`Riquadro destinatario di ${row.name}`} className="mt-2 space-y-2" onSubmit={submit}>
    <label className="block text-xs">Righe del riquadro
      <textarea name="text" required rows={12} defaultValue={row.recipient_box?.text ?? ""} className="form-control w-72 font-mono" />
    </label>
    <label className="block text-xs">Motivo
      <input name="reason" required maxLength={4000} className="form-control w-72" />
    </label>
    <p className="text-xs text-slate-600">La prima riga è il nome, una riga vuota lascia spazio. Deve riportare il codice fiscale {row.tax_code}. Le bozze si ridisegnano subito; gli avvisi definitivi non cambiano.</p>
    <div className="flex gap-2">
      <button type="submit" className="btn-primary" disabled={busy}>Salva il riquadro</button>
      <button type="button" className="btn-secondary" onClick={onCancel}>Annulla</button>
    </div>
  </form>;
}
