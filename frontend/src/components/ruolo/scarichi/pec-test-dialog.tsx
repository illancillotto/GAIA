"use client";

import { useState, type FormEvent } from "react";

import { sendScarichi } from "@/lib/ruolo-scarichi-api";
import type { PecPreview, PecTest, PecTestOptions } from "@/types/ruolo-scarichi";
import { ErrorNote, message } from "./shared";

type Props = { token: string; preview: PecPreview; options: PecTestOptions; onCancel: () => void; onSent: (test: PecTest) => void };

export function megabytes(size: number): string {
  return `${(size / 1024 / 1024).toLocaleString("it-IT", { maximumFractionDigits: 2 })} MB`;
}

function newKey(): string {
  return `prova-${crypto.randomUUID()}`;
}

const OTHER = "altro";

/** A real PEC to an address of the server's list, or to one written here: same message, marked as a test, never a notification. */
export function PecTestDialog({ token, preview, options, onCancel, onSent }: Props) {
  const [choice, setChoice] = useState(options.recipients[0] ?? (options.free_recipient ? OTHER : ""));
  const [written, setWritten] = useState("");
  const recipient = choice === OTHER ? written.trim() : choice;
  const [understood, setUnderstood] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // One key for this dialog: a second click or a retry returns the same test.
  const [key] = useState(newKey);
  const files = preview.package?.entries.length ?? 0;
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const body = { account_id: preview.account.id, recipient, expected_preview_fingerprint: preview.preview_fingerprint, idempotency_key: key };
      onSent(await sendScarichi<PecTest>(token, "POST", `/notices/${preview.notice.id}/pec/test`, body));
    } catch (failure) {
      setError(message(failure));
    } finally {
      setBusy(false);
    }
  };
  return <form role="dialog" aria-label="PEC di prova" className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm" onSubmit={submit}>
    <p role="note" className="font-semibold text-amber-900">Attenzione: è una PEC reale. Parte davvero dall&apos;account {preview.account.sender} verso l&apos;indirizzo di prova scelto, con l&apos;oggetto che inizia per «[TEST GAIA – NON È UNA NOTIFICA]». Non arriva al contribuente, non è una notifica e non cambia l&apos;avviso.</p>
    <label className="block">Destinatario di prova
      <select className="form-control mt-1 w-full" required value={choice} onChange={(event) => setChoice(event.target.value)}>
        {options.recipients.map((address) => <option key={address} value={address}>{address}</option>)}
        {options.free_recipient && <option value={OTHER}>Altro indirizzo (scrivilo a mano)</option>}
      </select>
    </label>
    {choice === OTHER && <label className="block">Indirizzo del collega
      <input type="email" required maxLength={254} placeholder="nome@esempio.it" className="form-control mt-1 w-full" value={written} onChange={(event) => setWritten(event.target.value)} />
      <small className="block text-slate-600">PEC o email normale. Le PEC dei contribuenti vengono rifiutate.</small>
    </label>}
    <ul className="list-disc pl-5">
      <li>Oggetto: [TEST GAIA – NON È UNA NOTIFICA] {preview.subject}</li>
      <li>Avviso {preview.primary.filename}{files > 0 ? ` e ZIP con ${files} allegati` : ", senza ZIP"}</li>
      {/* The test starts only when the server measured the message within the limit. */}
      <li>Peso: {megabytes(Number(preview.sizes.mime))}</li>
    </ul>
    <label className="flex items-start gap-2"><input type="checkbox" checked={understood} onChange={(event) => setUnderstood(event.target.checked)} /> Ho capito che parte una PEC reale di prova</label>
    <ErrorNote error={error} />
    <div className="flex flex-wrap gap-2">
      <button type="submit" className="btn-primary" disabled={busy || !understood || !recipient}>{busy ? "Invio in corso..." : "Invia la PEC di prova"}</button>
      <button type="button" className="btn-secondary" disabled={busy} onClick={onCancel}>Annulla</button>
    </div>
  </form>;
}
