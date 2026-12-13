"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { CommunicationComposer } from "@/components/communications/composer";
import { RuoloModulePage } from "@/components/ruolo/module-page";
import { communications } from "@/lib/communications-api";
import { readScarichi } from "@/lib/ruolo-scarichi-api";
import { useSessionBootstrap } from "@/lib/use-session-bootstrap";
import type { Account, Communication } from "@/types/communications";

/** One scarichi PEC or courtesy email: the Communications composer, under the scarichi sections. */
export function ScarichiMessagePage({ messageId }: { messageId: string }) {
  const session = useSessionBootstrap();
  const canApprove = session.grantedSectionKeys?.includes("ruolo.scarichi.approve") ?? false;
  return <RuoloModulePage title="Comunicazione avviso scarichi" description="Verifica, approvazione e invio di una PEC o email di cortesia." breadcrumb="Scarichi" requiredSection="ruolo.scarichi.view">
    <Link className="btn-secondary" href="/ruolo/scarichi">Torna agli scarichi</Link>
    {session.token && <MessageReview key={JSON.stringify([messageId, session.token])} id={messageId} token={session.token} canApprove={canApprove} />}
  </RuoloModulePage>;
}

function MessageReview({ id, token, canApprove }: { id: string; token: string; canApprove: boolean }) {
  const [message, setMessage] = useState<Communication>();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const options = canApprove ? readScarichi<{ accounts: Account[] }>(token, "/pec/options") : Promise.resolve({ accounts: [] });
    Promise.all([communications<Communication>(token, `/messages/${id}`, undefined, "GET", controller.signal), options])
      .then(([value, available]) => { if (!controller.signal.aborted) { setMessage(value); setAccounts(available.accounts); } })
      .catch((reason: Error) => { if (!controller.signal.aborted) setError(reason.message); });
    return () => controller.abort();
  }, [id, token, canApprove]);
  if (error) return <p role="alert">{error}</p>;
  if (!message) return <p role="status">Caricamento comunicazione...</p>;
  return <CommunicationComposer key={`${message.id}:${message.version}`} token={token} message={message} accounts={accounts} canEdit={canApprove} onChange={setMessage} />;
}
