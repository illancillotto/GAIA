"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { RuoloModulePage } from "@/components/ruolo/module-page";
import { communications } from "@/lib/communications-api";
import { useSessionBootstrap } from "@/lib/use-session-bootstrap";
import type { Account, Communication } from "@/types/communications";
import { CommunicationComposer } from "./composer";

export function ResendPage({ messageId }: { messageId: string }) {
  const session = useSessionBootstrap();
  return <RuoloModulePage title="Reinvia comunicazione" description="Revisione di una spedizione fallita." requiredSection="ruolo.tributi.manage_status">
    <Link className="btn-secondary" href="/ruolo/tributi/solleciti/registro">Torna al registro</Link>
    {session.token && <ResendReview key={JSON.stringify([messageId, session.token])} id={messageId} token={session.token} />}
  </RuoloModulePage>;
}

function ResendReview({ id, token }: { id: string; token: string }) {
  const [original, setOriginal] = useState<Communication>();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [draft, setDraft] = useState<Communication>();
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([communications<Communication>(token, `/messages/${id}`, undefined, "GET", controller.signal),
      communications<Account[]>(token, "/accounts", undefined, "GET", controller.signal)])
      .then(([source, available]) => { if (!controller.signal.aborted) { setOriginal(source); setAccounts(available); } })
      .catch(() => { if (!controller.signal.aborted) setError("Impossibile caricare la comunicazione."); });
    return () => controller.abort();
  }, [id, token]);

  async function prepare(source: Communication) {
    setBusy(true); setError("");
    try {
      setDraft(await communications<Communication>(token, `/messages/${source.id}/resend`, { expected_version: source.version, reason: reason.trim() || null }));
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Preparazione del reinvio fallita."); }
    finally { setBusy(false); }
  }
  if (draft) return <CommunicationComposer key={`${draft.id}:${draft.version}`} token={token} message={draft} accounts={accounts} canEdit onChange={setDraft} />;
  return <section className="mt-4 space-y-3 rounded-2xl border bg-white p-4">
    {error && <p role="alert">{error}</p>}
    {original && <>
      <h2 className="font-semibold">Avviso {original.notice_number} · {original.channel.toUpperCase()}</h2>
      <p>Destinatario: {original.recipient}</p>
      <p>Prepara la bozza, verifica il PDF e approva il nuovo invio.</p>
      {original.eligibility_override && <label className="block">Motivo della nuova deroga
        <textarea className="block rounded border p-2" value={reason} maxLength={500} onChange={event => setReason(event.target.value)} />
      </label>}
      <button className="btn-primary" disabled={busy || Boolean(original.eligibility_override && !reason.trim())} onClick={() => void prepare(original)}>Prepara reinvio</button>
    </>}
  </section>;
}
