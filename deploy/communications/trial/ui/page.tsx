"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ChannelWorkspace } from "@/components/communications/workspace";
import { getStoredAccessToken } from "@/lib/auth";
import { communications } from "@/lib/communications-api";
import { request } from "@/lib/api";

import { ComposerActionsContext } from "@/components/communications/composer-form";
import { TrialActions } from "./trial-actions";
import { trialChannel } from "./channel";

function requestId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

export default function Trials() {
  const { channel, label } = trialChannel();
  const [token, setToken] = useState("");
  const [access, setAccess] = useState("Verifica della sessione GAIA…");
  const [recipient, setRecipient] = useState("");
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    const session = getStoredAccessToken();
    if (!session) { setAccess("Accedi a GAIA e riapri questa pagina."); return; }
    communications(session, "/accounts").then(() => setToken(session))
      .catch((failure: Error) => setAccess(failure.message));
  }, []);
  async function create(event: FormEvent) {
    event.preventDefault();
    const id = key || requestId();
    setKey(id); setBusy(true); setError("");
    try {
      const value = await request<{ numero: string }>(`/collaudo-${channel}/nuova`, {
        method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ recipient: recipient.trim(), request_id: id }),
      });
      setNotice(value.numero); setKey("");
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Preparazione non riuscita"); }
    finally { setBusy(false); }
  }
  return <main className="mx-auto max-w-screen-2xl space-y-5 p-5">
    {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- Il collegamento esce dal basePath del collaudo ed entra nel frontend GAIA. */}
    <a className="btn-secondary" href={`/ruolo/tributi/solleciti/${channel}`}>Torna a Invio {label}</a>
    <h1 className="text-2xl font-bold">Prove invio {label} · Avvisi 2021</h1>
    {token ? <>
      <p>Il facsimile contiene dati fittizi. Con «Invia {label}» la casella Tributi spedirà realmente al recapito verificato.</p>
      <form onSubmit={create} className="flex flex-wrap items-end gap-3 rounded-xl border bg-white p-4">
        <label className="grid gap-1">{label} destinataria<input type="email" className="rounded border p-2" required value={recipient} disabled={busy} onChange={event => { setRecipient(event.target.value); setKey(""); }} /></label>
        <button className="btn-primary" disabled={busy}>{busy ? "Preparazione del PDF…" : "Prepara un nuovo avviso"}</button>
      </form>
      {notice && <p role="status">Avviso <strong>{notice}</strong> pronto. Seleziona la sua riga per controllare il modello e il PDF.</p>}
      {error && <p role="alert">{error}</p>}
      <ComposerActionsContext.Provider value={TrialActions}>
        <ChannelWorkspace key={notice} channel={channel} canEdit token={token} />
      </ComposerActionsContext.Provider>
    </> : <p role="status">{access} <a className="underline" href="/login">Accedi a GAIA</a></p>}
  </main>;
}
