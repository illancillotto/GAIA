"use client";

import { useEffect, useState } from "react";

import { readScarichi, sendScarichi } from "@/lib/ruolo-scarichi-api";
import type { PecMessage } from "@/types/ruolo-scarichi";
import { ErrorNote, message, useCommand, type Access } from "./shared";

const HOLDERS = ["{nome}", "{codice_fiscale}", "{numero_avviso}", "{protocollo}", "{anni}", "{totale}", "{destinatario}", "{qualifica}"];

/** The PEC text written once for every notice; saving it is the office's approval. */
export function PecMessageEditor({ access, onDirty }: { access: Access; onDirty: (dirty: boolean) => void }) {
  const [form, setForm] = useState<PecMessage | null>(null);
  const [dirty, setDirty] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const command = useCommand(() => undefined);
  useEffect(() => {
    let active = true;
    readScarichi<PecMessage>(access.token, "/pec/message").then(
      (data) => active && setForm(data), (error: unknown) => active && setFailure(message(error)));
    return () => { active = false; };
  }, [access.token]);
  if (!form) return failure ? <ErrorNote error={failure} /> : <p role="status" className="text-sm">Caricamento del messaggio...</p>;

  const mark = (value: boolean) => { setDirty(value); onDirty(value); };
  const change = (patch: Partial<PecMessage>) => { setForm({ ...form, ...patch }); mark(true); };
  const save = () => void command.run(async () => {
    setForm(await sendScarichi<PecMessage>(access.token, "PUT", "/pec/message", { subject: form.subject, body: form.body }));
    mark(false);
  });
  return <div className="space-y-3">
    <p className="text-sm text-slate-600">
      È il testo della PEC che accompagna l&apos;avviso. Si scrive una volta sola: GAIA lo compila per ogni contribuente, e prima dell&apos;invio si può ancora cambiare per uno solo.
      Al posto di {HOLDERS.map((name) => <code key={name} className="mr-1">{name}</code>)} GAIA scrive i dati dell&apos;avviso.
    </p>
    {!form.saved && <p className="text-sm text-amber-800">Testo proposto, non ancora approvato: leggilo, correggilo se serve e salvalo. Finché non è salvato le PEC non si possono scrivere.</p>}
    <label className="block text-sm">Oggetto<input className="form-control w-full" maxLength={200} value={form.subject} onChange={(event) => change({ subject: event.target.value })} /></label>
    <label className="block text-sm">Testo della PEC<textarea rows={13} className="form-textarea w-full" maxLength={10000} value={form.body} onChange={(event) => change({ body: event.target.value })} /></label>
    <ErrorNote error={command.error} />
    <button type="button" className="btn-primary" disabled={command.busy || !access.canApprove || (form.saved && !dirty) || !form.subject.trim() || !form.body.trim()} onClick={save}>Salva il messaggio PEC</button>
  </div>;
}
