"use client";

import { useState, type FormEvent } from "react";

import { sendScarichi } from "@/lib/ruolo-scarichi-api";
import type { ScarichiRecipient } from "@/types/ruolo-scarichi";
import { ReasonButton, type Command } from "./shared";

/** At most three active additional PECs per taxpayer: the backend refuses a fourth one. */
export const MAX_EXTRA_PECS = 3;

type Props = { row: ScarichiRecipient; token: string; canApprove: boolean; command: Command };

/** «PEC aggiuntive»: valid for every year of the taxpayer, never written into Utenze. */
export function ExtraPecsCell({ row, token, canApprove, command }: Props) {
  const [adding, setAdding] = useState(false);
  const revoke = (id: string, reason: string) => void command.run(() => sendScarichi(token, "DELETE", `/extra-pecs/${id}`, { reason }));
  const add = (body: Record<string, string>) => void command.run(async () => {
    await sendScarichi(token, "POST", `/recipients/${row.tax_code}/extra-pecs`, body);
    setAdding(false);
  });
  return <td>
    {row.extra_pecs.length === 0 && <small className="block text-slate-500">Nessuna</small>}
    <ul className="space-y-1">{row.extra_pecs.map((extra) => <li key={extra.id}>
      <small className="block"><strong>{extra.label}</strong>: {extra.address}</small>
      <small className="block text-slate-500">Rif. {extra.reference}</small>
      {canApprove && <ReasonButton label={`Ritira ${extra.address}`} busy={command.busy} onConfirm={(reason) => revoke(extra.id, reason)} />}
    </li>)}</ul>
    {canApprove && !adding && row.extra_pecs.length < MAX_EXTRA_PECS && <button type="button" className="btn-secondary" disabled={command.busy} onClick={() => setAdding(true)}>Aggiungi PEC</button>}
    {adding && <ExtraPecForm name={row.name} busy={command.busy} onSave={add} onCancel={() => setAdding(false)} />}
  </td>;
}

const FIELDS: [string, string, number][] = [["address", "Indirizzo PEC", 254], ["label", "Ruolo (es. Liquidatore)", 120], ["reference", "Riferimento del documento", 4000], ["reason", "Motivo", 4000]];

function ExtraPecForm({ name, busy, onSave, onCancel }: { name: string; busy: boolean; onSave: (body: Record<string, string>) => void; onCancel: () => void }) {
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    onSave(Object.fromEntries(FIELDS.map(([field]) => [field, String(data.get(field)).trim()])));
  };
  return <form aria-label={`Nuova PEC aggiuntiva per ${name}`} className="mt-2 space-y-2" onSubmit={submit}>
    {FIELDS.map(([field, label, size]) => <label key={field} className="block text-xs">{label}
      <input name={field} type={field === "address" ? "email" : "text"} required maxLength={size} className="form-control w-56" />
    </label>)}
    <p className="text-xs text-slate-600">Riceverà la stessa PEC dell&apos;avviso, in un messaggio a parte. La notifica resta quella della PEC principale.</p>
    <div className="flex gap-2">
      <button type="submit" className="btn-primary" disabled={busy}>Salva la PEC aggiuntiva</button>
      <button type="button" className="btn-secondary" onClick={onCancel}>Annulla</button>
    </div>
  </form>;
}
