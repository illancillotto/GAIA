"use client";

import { useState, type FormEvent } from "react";

import { sendPosta, useAction } from "./api";
import type { AdminMailbox } from "./types";

const HOSTS = { pec: "imaps.pec.aruba.it", email: "imaps.aruba.it" };
type Props = { mailbox?: AdminMailbox; onDone: () => void; onCancel: () => void };

/** Address and password are enough for the body's Aruba mailboxes; the rest is already filled in. */
export function MailboxForm({ mailbox, onDone, onCancel }: Props) {
  const [kind, setKind] = useState(mailbox?.kind ?? "pec");
  const [host, setHost] = useState(mailbox?.imap_host ?? HOSTS.pec);
  const { busy, error, run } = useAction();
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const written = Object.fromEntries([...new FormData(event.currentTarget)].filter(([, value]) => value !== ""));
    void run(async () => {
      await (mailbox ? sendPosta("PATCH", `/gestione/caselle/${mailbox.id}`, written) : sendPosta("POST", "/gestione/caselle", { ...written, kind }));
      onDone();
    });
  };
  const choose = (next: "pec" | "email") => {
    setKind(next);
    setHost(HOSTS[next]);
  };
  return <form aria-label={mailbox ? `Modifica ${mailbox.name}` : "Aggiungi una casella"} className="space-y-4" onSubmit={submit}>
    {!mailbox && <fieldset className="flex gap-4 text-sm">
      <legend className="sr-only">Tipo di casella</legend>
      <label className="flex items-center gap-2"><input type="radio" checked={kind === "pec"} onChange={() => choose("pec")} /> PEC</label>
      <label className="flex items-center gap-2"><input type="radio" checked={kind === "email"} onChange={() => choose("email")} /> Email normale</label>
    </fieldset>}
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm">Nome da mostrare<input name="name" required maxLength={120} className="form-control mt-1" defaultValue={mailbox?.name} placeholder="Ufficio Tributi" /></label>
      {!mailbox && <label className="text-sm">Indirizzo<input name="address" type="email" required maxLength={254} className="form-control mt-1" autoComplete="off" /></label>}
      <label className="text-sm">{mailbox ? "Nuova password (lascia vuoto per non cambiarla)" : "Password della casella"}<input name="password" type="password" required={!mailbox} maxLength={500} className="form-control mt-1" autoComplete="new-password" /></label>
    </div>
    <details className="text-sm">
      <summary className="cursor-pointer text-[#1D4E35]">Server di posta</summary>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label>Server IMAP (porta 993)<input name="imap_host" required maxLength={253} className="form-control mt-1" value={host} onChange={(event) => setHost(event.target.value)} /></label>
        <label>Nome utente, se diverso dall&apos;indirizzo<input name="username" maxLength={254} className="form-control mt-1" defaultValue={mailbox?.username} autoComplete="off" /></label>
      </div>
    </details>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    <div className="flex flex-wrap gap-2">
      <button type="submit" className="btn-primary" disabled={busy}>{busy ? "Verifica dell'accesso…" : mailbox ? "Salva" : "Verifica e aggiungi"}</button>
      <button type="button" className="btn-secondary" disabled={busy} onClick={onCancel}>Annulla</button>
    </div>
  </form>;
}
