"use client";

import { useState, type FormEvent } from "react";

import { Badge } from "@/components/ui/badge";
import { readPosta, readPostaFile, saveFile, sendPosta, useAction, usePosta } from "./api";
import { AttachmentList } from "./AttachmentList";
import { day, moment, receiptLabel, safeHtml } from "./presentation";
import type { HistoryEvent, MessageDetail } from "./types";

type Props = { id: string; isSuperAdmin: boolean; onOpen: (id: string) => void; onClose: () => void; onChanged: () => void };
type PartProps = { message: MessageDetail };

function Field({ label, value }: { label: string; value: string }) {
  if (!value) return null;
  return <div className="flex gap-2"><dt className="w-14 shrink-0 text-gray-500">{label}</dt><dd className="min-w-0 [overflow-wrap:anywhere]">{value}</dd></div>;
}

function Body({ message }: PartProps) {
  const [html, setHtml] = useState<string | null>(null);
  const { busy, error, run } = useAction();
  const toggle = () => run(async () => {
    setHtml(html === null ? (await readPosta<{ html: string }>(`/messaggi/${message.id}/html`)).html : null);
  });
  return <section aria-label="Testo del messaggio" className="space-y-2">
    {!message.readable && <p className="text-sm text-amber-800">Il messaggio è conservato, ma il contenuto non è leggibile da GAIA. Scarica l&apos;originale per aprirlo con un programma di posta.</p>}
    {html
      ? <iframe title="Messaggio con la grafica originale" sandbox="" srcDoc={safeHtml(html)} className="h-[60vh] w-full rounded-lg border border-gray-200 bg-white" />
      : <p className="whitespace-pre-wrap text-sm leading-6 text-gray-800 [overflow-wrap:anywhere]">{message.body_text || "Il messaggio non contiene testo."}</p>}
    {html === "" && <p className="text-sm text-gray-500">Questo messaggio non ha una versione grafica.</p>}
    <button type="button" disabled={busy} className="text-sm font-medium text-[#1D4E35] underline" onClick={toggle}>{html === null ? "Mostra con la grafica originale" : "Mostra solo il testo"}</button>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
  </section>;
}

function Links({ message, onOpen }: PartProps & { onOpen: (id: string) => void }) {
  if (message.original_id) {
    const original = message.original_id;
    return <button type="button" className="btn-secondary" onClick={() => onOpen(original)}>Apri il messaggio a cui si riferisce</button>;
  }
  if (message.receipts.length === 0) return null;
  return <section aria-label="Ricevute PEC" className="space-y-1">
    <h3 className="label-caption">Ricevute PEC</h3>
    <ul className="space-y-1 text-sm">
      {message.receipts.map((item) => <li key={item.id}>
        <button type="button" className="text-left text-[#1D4E35] underline" onClick={() => onOpen(item.id)}>{receiptLabel(item.receipt_type)}, {moment(item.sent_at)}</button>
      </li>)}
    </ul>
  </section>;
}

function Removal({ message, onChanged }: PartProps & { onChanged: () => void }) {
  const [asking, setAsking] = useState(false);
  const { busy, error, run } = useAction();
  const act = (action: string, body?: unknown) => run(async () => {
    await sendPosta("POST", `/messaggi/${message.id}/${action}`, body);
    onChanged();
  });
  const discard = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void act("elimina", { reason: new FormData(event.currentTarget).get("reason") });
  };
  return <div className="space-y-2">
    {message.deleted_at && <button type="button" className="btn-secondary" disabled={busy} onClick={() => act("ripristina")}>Ripristina dal cestino</button>}
    {!message.deleted_at && !asking && <button type="button" className="btn-danger" onClick={() => setAsking(true)}>Elimina da GAIA</button>}
    {asking && <form aria-label="Elimina da GAIA" className="space-y-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm" onSubmit={discard}>
      <p>Il messaggio va nel cestino di GAIA e dopo 30 giorni viene cancellato per sempre. Nella casella di posta non cambia nulla.</p>
      <label className="block">Motivo
        <input name="reason" className="form-control mt-1" required minLength={5} maxLength={500} pattern=".*\S.{3,}\S.*" autoFocus />
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="btn-danger" disabled={busy}>Sposta nel cestino</button>
        <button type="button" className="btn-secondary" onClick={() => setAsking(false)}>Annulla</button>
      </div>
    </form>}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
  </div>;
}

function History({ id }: { id: string }) {
  const { data, error } = usePosta<HistoryEvent[]>(`/messaggi/${id}/cronologia`);
  if (error) return <p role="alert" className="text-sm text-red-700">{error}</p>;
  return <ul className="mt-2 space-y-1 text-sm text-gray-600">
    {data?.map((event) => <li key={`${event.created_at}${event.action}`}>{moment(event.created_at)}: {event.action} da {event.actor_name}</li>)}
  </ul>;
}

function HistoryPanel({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  return <div>
    <button type="button" aria-expanded={open} className="text-sm font-medium text-[#1D4E35] underline" onClick={() => setOpen(!open)}>Chi ha aperto questo messaggio</button>
    {open && <History id={id} />}
  </div>;
}

function Heading({ message }: PartProps) {
  return <>
    {message.deleted_at && message.purge_after && <p role="note" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">Nel cestino: verrà cancellato per sempre il {day(message.purge_after)}. Motivo: {message.delete_reason}</p>}
    <h2 className="text-lg font-semibold text-gray-900 [overflow-wrap:anywhere]">{message.subject || "(senza oggetto)"}</h2>
    <dl className="space-y-1 text-sm">
      <Field label="Da" value={message.sender} />
      <Field label="A" value={message.recipients} />
      <Field label="Cc" value={message.copies} />
      <Field label="Data" value={moment(message.sent_at)} />
      <Field label="Cartella" value={message.folder_label} />
    </dl>
    {message.kind === "ricevuta" && <Badge>{receiptLabel(message.receipt_type)}</Badge>}
    {message.kind === "anomalia" && <p className="text-sm text-amber-800">Il gestore PEC segnala un&apos;anomalia: il messaggio potrebbe non essere una PEC valida.</p>}
  </>;
}

function Message({ message, isSuperAdmin, onOpen, onChanged }: PartProps & Omit<Props, "id" | "onClose">) {
  const { busy, error, run } = useAction();
  const download = () => run(async () => {
    saveFile(await readPostaFile(`/messaggi/${message.id}/originale`), `${message.subject.replace(/[\\/:*?"<>|]+/g, "_").slice(0, 100) || "messaggio"}.eml`);
  });
  return <div className="space-y-5">
    <Heading message={message} />
    {message.attachments.length > 0 && <AttachmentList messageId={message.id} items={message.attachments} />}
    <Body message={message} />
    <Links message={message} onOpen={onOpen} />
    <div className="flex flex-wrap items-start gap-2 border-t border-gray-100 pt-4">
      <button type="button" className="btn-secondary" disabled={busy} onClick={download}>Scarica l&apos;originale (.eml)</button>
      {message.can_delete && <Removal message={message} onChanged={onChanged} />}
    </div>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {isSuperAdmin && <HistoryPanel id={message.id} />}
  </div>;
}

export function MessageView({ id, onClose, ...actions }: Props) {
  const { data, error, loading } = usePosta<MessageDetail>(`/messaggi/${id}`);
  return <article aria-label="Messaggio aperto" className="panel-card min-w-0">
    <button type="button" className="mb-4 text-sm font-medium text-[#1D4E35] underline" onClick={onClose}>Chiudi il messaggio</button>
    {loading && <p role="status" className="text-sm text-gray-500">Apertura del messaggio…</p>}
    {error && !loading && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {data && !loading && <Message key={data.id} message={data} {...actions} />}
  </article>;
}
