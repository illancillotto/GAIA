"use client";

import { useState, type FormEvent } from "react";

import { NoticeRecipientPicker, type NoticeRecipient } from "@/components/ruolo/notice-recipient/notice-recipient-picker";
import { NOTICE_ROLES, NoticeRoleOptions, type NoticeRole } from "@/components/ruolo/notice-recipient/notice-role-options";
import { sendScarichi } from "@/lib/ruolo-scarichi-api";
import type { ScarichiHolder, ScarichiRecipient } from "@/types/ruolo-scarichi";
import { ReasonButton, type Access, type Command } from "./shared";

const PUBLIC: Record<string, string> = { comune: "un Comune", ente: "un altro ente" };

type Props = { row: ScarichiRecipient; access: Access; command: Command };

/** «Intestazione»: the drafts of the taxpayer are addressed to an heir, coobligor or new holder. */
export function HolderCell({ row, access, command }: Props) {
  const [editing, setEditing] = useState(false);
  const holder = row.holder ?? null;
  const revoke = (id: string, reason: string) => void command.run(() => sendScarichi(access.token, "DELETE", `/holders/${id}`, { reason }));
  const assign = (body: Record<string, unknown>) => void command.run(async () => {
    await sendScarichi(access.token, "POST", `/recipients/${row.tax_code}/holder`, body);
    setEditing(false);
  });
  const canAssign = access.canApprove && access.canUseUtenze;
  return <td>
    {holder ? <HolderSummary holder={holder} /> : <small className="block text-slate-500">Intestatario</small>}
    {holder && access.canApprove && <ReasonButton label="Ritira intestazione" busy={command.busy} onConfirm={(reason) => revoke(holder.id, reason)} />}
    {!holder && canAssign && !editing && <button type="button" className="btn-secondary" disabled={command.busy} onClick={() => setEditing(true)}>Intesta a un destinatario</button>}
    {!holder && access.canApprove && !access.canUseUtenze && <small className="block text-slate-500">Serve l&apos;accesso a Utenze per scegliere il destinatario.</small>}
    {editing && <HolderForm token={access.token} row={row} busy={command.busy} onSave={assign} onCancel={() => setEditing(false)} />}
  </td>;
}

export function HolderSummary({ holder }: { holder: ScarichiHolder }) {
  return <div className="space-y-0.5">
    <small className="block"><strong>{NOTICE_ROLES[holder.role]}</strong>: {holder.name} ({holder.recipient_tax_code})</small>
    <small className="block">PEC: {holder.pec ?? "nessuna in Utenze"}</small>
    <small className="block">{holder.address || "Indirizzo mancante"}</small>
    {!holder.reachable && <small className="block text-rose-700">Senza PEC e con indirizzo incompleto: {holder.postal_problems.join(", ")}</small>}
    <small className="block text-slate-500">Motivo: {holder.reason}</small>
  </div>;
}

type FormProps = { token: string; row: ScarichiRecipient; busy: boolean; onSave: (body: Record<string, unknown>) => void; onCancel: () => void };

function HolderForm({ token, row, busy, onSave, onCancel }: FormProps) {
  const [recipient, setRecipient] = useState<NoticeRecipient>();
  const [role, setRole] = useState<NoticeRole>("heir");
  const publicBody = row.category ? PUBLIC[row.category] : undefined;
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    onSave({ subject_id: recipient?.id, role, reason: String(data.get("reason")).trim(), confirm_category: data.get("confirm") === "on" });
  };
  return <form aria-label={`Intestazione degli avvisi di ${row.name}`} className="mt-2 space-y-2" onSubmit={submit}>
    {recipient
      ? <p className="text-sm"><strong>{recipient.display_name}</strong> {recipient.codice_fiscale ?? recipient.partita_iva} <button type="button" className="underline" onClick={() => setRecipient(undefined)}>Cambia</button></p>
      : <NoticeRecipientPicker token={token} onSelect={setRecipient} />}
    <label className="block text-xs">Qualifica
      <select className="form-control w-56" value={role} onChange={(event) => setRole(event.target.value as NoticeRole)}><NoticeRoleOptions /></select>
    </label>
    <label className="block text-xs">Motivo
      <input name="reason" required maxLength={4000} className="form-control w-56" />
    </label>
    {publicBody && <label className="flex items-center gap-2 text-xs"><input type="checkbox" name="confirm" required />Confermo: il contribuente è {publicBody}, non un privato</label>}
    <p className="text-xs text-slate-600">Le bozze del contribuente saranno intestate al destinatario, con la qualifica e il suo recapito. Numero, importi e allegati restano quelli del contribuente; gli avvisi già definitivi non cambiano.</p>
    <div className="flex gap-2">
      <button type="submit" className="btn-primary" disabled={busy || !recipient}>Salva l&apos;intestazione</button>
      <button type="button" className="btn-secondary" onClick={onCancel}>Annulla</button>
    </div>
  </form>;
}

/** The holder printed on a notice, under the taxpayer's name. */
export function NoticeHolder({ name, qualification }: { name?: string | null; qualification?: string | null }) {
  if (!name) return null;
  return <small className="block text-sky-800">Intestato a {name}, {qualification}</small>;
}
