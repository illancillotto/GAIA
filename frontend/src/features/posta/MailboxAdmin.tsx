"use client";

import { useEffect, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { MailIcon } from "@/components/ui/icons";
import { sendPosta, useAction, usePosta } from "./api";
import { MailboxForm } from "./MailboxForm";
import { PeopleForm } from "./PeopleForm";
import { bytes, count, mailboxState, moment } from "./presentation";
import type { AdminMailbox } from "./types";

type CardProps = { mailbox: AdminMailbox; onChanged: () => void };

function Progress({ mailbox }: { mailbox: AdminMailbox }) {
  return <div className="space-y-1 text-sm text-gray-600">
    <p>In GAIA: {count(mailbox.messages, "messaggio", "messaggi")}, {bytes(mailbox.archived_bytes)}
      {mailbox.measured_messages !== null && <> · Nella casella: {count(mailbox.measured_messages, "messaggio", "messaggi")}, {bytes(mailbox.measured_bytes ?? 0)}</>}</p>
    {mailbox.state === "da_confermare" && <p className="text-amber-800">Se confermi, GAIA copia tutto lo storico nelle ore serali e notturne e controlla i nuovi messaggi tutto il giorno. La casella non viene modificata.</p>}
    {mailbox.last_sync_at && <p>Ultimo controllo riuscito: {moment(mailbox.last_sync_at)}</p>}
    {mailbox.last_error && <p role="alert" className="text-red-700">{mailbox.last_error}</p>}
    {mailbox.skipped_total > 0 && <details className="text-amber-800">
      <summary className="cursor-pointer">{count(mailbox.skipped_total, "messaggio non copiato", "messaggi non copiati")}</summary>
      <ul className="mt-1 list-disc pl-5">{mailbox.skipped.map((item) => <li key={`${item.created_at}${item.reason}`}>{item.folder}: {item.reason}</li>)}</ul>
    </details>}
  </div>;
}

function MailboxCard({ mailbox, onChanged }: CardProps) {
  const [panel, setPanel] = useState<"edit" | "people" | null>(null);
  const { busy, error, run } = useAction();
  const { label, tone } = mailboxState(mailbox);
  const act = (action: string) => run(async () => {
    await sendPosta("POST", `/gestione/caselle/${mailbox.id}/${action}`);
    onChanged();
  });
  const done = () => {
    setPanel(null);
    onChanged();
  };
  const closed = { onDone: done, onCancel: () => setPanel(null) };
  return <article aria-label={mailbox.name} className="panel-card space-y-3">
    <header className="flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0">
        <h2 className="font-semibold text-gray-900">{mailbox.name}</h2>
        <p className="text-sm text-gray-600 [overflow-wrap:anywhere]">{mailbox.address} · {mailbox.kind === "pec" ? "PEC" : "Email"}</p>
      </div>
      <Badge variant={tone}>{label}</Badge>
    </header>
    <Progress mailbox={mailbox} />
    <div className="flex flex-wrap gap-2">
      {mailbox.state === "da_confermare" && <button type="button" className="btn-primary" disabled={busy} onClick={() => act("avvia")}>Conferma e copia lo storico</button>}
      {["pausa", "bloccata"].includes(mailbox.state) && <button type="button" className="btn-primary" disabled={busy} onClick={() => act("avvia")}>Riprendi</button>}
      {mailbox.state === "attiva" && <button type="button" className="btn-secondary" disabled={busy} onClick={() => act("pausa")}>Metti in pausa</button>}
      <button type="button" className="btn-secondary" onClick={() => setPanel("people")}>{`Persone (${mailbox.people})`}</button>
      <button type="button" className="btn-secondary" onClick={() => setPanel("edit")}>Modifica</button>
    </div>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {panel && <div className="border-t border-gray-100 pt-4">
      {panel === "edit" ? <MailboxForm mailbox={mailbox} {...closed} /> : <PeopleForm mailbox={mailbox} {...closed} />}
    </div>}
  </article>;
}

export function MailboxAdmin() {
  const [refresh, setRefresh] = useState(0);
  const [adding, setAdding] = useState(false);
  const { data, error } = usePosta<AdminMailbox[]>("/gestione/caselle", refresh);
  const reload = () => setRefresh((value) => value + 1);
  useEffect(() => {
    const timer = setInterval(() => setRefresh((value) => value + 1), 15_000);
    return () => clearInterval(timer);
  }, []);
  return <div className="page-stack">
    {adding
      ? <section className="panel-card"><MailboxForm onDone={() => { setAdding(false); reload(); }} onCancel={() => setAdding(false)} /></section>
      : <div><button type="button" className="btn-primary" onClick={() => setAdding(true)}>Aggiungi una casella</button></div>}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {data?.length === 0 && <EmptyState icon={MailIcon} title="Nessuna casella" description="Aggiungi la prima: GAIA la misura e ti mostra quanto è grande prima di copiare." />}
    {data?.map((mailbox) => <MailboxCard key={mailbox.id} mailbox={mailbox} onChanged={reload} />)}
  </div>;
}
