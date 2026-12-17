"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { communications, receiptBlob } from "@/lib/communications-api";
import type { Communication } from "@/types/communications";
import { ReceiptReader } from "./receipt-reader";

type Receipt = { id: string; kind: string; created_at: string; occurred_at: string | null; reason: string | null };
type PendingReceipt = Pick<Receipt, "id" | "created_at"> & { kind?: string | null };
type ReceiptStatus = { receipts: Receipt[]; pending: PendingReceipt[] };
type Props = { token: string; message: Communication };

const receiptStates = new Set(["submitted", "accepted", "delivered", "not_delivered", "uncertain"]);
const receiptTitles: Record<string, string> = {
  accepted: "Ricevuta di accettazione",
  delivered: "Ricevuta di avvenuta consegna",
  not_delivered: "Mancata consegna",
  dsn_delivered: "Rapporto di consegna email",
  dsn_delayed: "Rapporto di ritardo",
  provider_notice: "Avviso del gestore",
};
const pendingTitles: Record<string, string> = {
  accepted: "Accettazione · da verificare",
  delivered: "Avvenuta consegna · da verificare",
  not_delivered: "Mancata consegna · da verificare",
};
const fileKinds: Record<string, string> = { accepted: "accettazione", delivered: "avvenuta_consegna", not_delivered: "mancata_consegna" };
const localTime = new Intl.DateTimeFormat("it-IT", {
  dateStyle: "short", timeStyle: "medium", timeZone: "Europe/Rome",
});

export function NoticeReceipts({ token, message }: Props) {
  const [refresh, setRefresh] = useState(0);
  if (!receiptStates.has(message.state)) return null;
  const params = new URLSearchParams({ view: "receipts", channel: message.channel, notice_number: message.notice_number });
  return <section aria-labelledby="notice-receipts-title" className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 id="notice-receipts-title" className="font-semibold">{message.channel === "pec" ? "Ricevute PEC" : "Rapporti di consegna email"}</h3>
      <div className="flex flex-wrap gap-2">
        <button className="btn-secondary" onClick={() => setRefresh(value => value + 1)}>Aggiorna ricevute</button>
        <Link className="btn-secondary" href={`/ruolo/tributi/solleciti/registro?${params}`}>Apri registro per questo avviso</Link>
      </div>
    </div>
    <ReceiptList key={JSON.stringify([token, message.id, message.state, refresh])} token={token} message={message} />
  </section>;
}

/** The receipts of one message, with the original to download. */
export function ReceiptList({ token, message }: { token: string; message: Pick<Communication, "id" | "channel"> }) {
  const [status, setStatus] = useState<ReceiptStatus | null>(null);
  const [error, setError] = useState("");
  const { id, channel } = message;
  useEffect(() => {
    const controller = new AbortController();
    communications<ReceiptStatus>(token, `/messages/${id}/receipt-status`, undefined, "GET", controller.signal)
      .then(result => { if (!controller.signal.aborted) setStatus(result); })
      .catch(() => { if (!controller.signal.aborted) setError("Caricamento delle ricevute non riuscito."); });
    return () => controller.abort();
  }, [token, id]);

  if (error) return <p role="alert">{error}</p>;
  if (!status) return <p role="status">Caricamento ricevute…</p>;
  if (!status.receipts.length && !status.pending.length) return <p className="text-sm text-slate-600">
    {channel === "pec" ? "Nessuna ricevuta PEC acquisita per questo invio." : "Nessun rapporto del gestore disponibile per questo invio."}
  </p>;
  return <ul className="divide-y border-t">
    {status.receipts.map(receipt => <ReceiptRow key={receipt.id} token={token} messageId={id} receiptId={receipt.id} title={receiptTitles[receipt.kind] ?? "Rapporto del gestore"} filename={fileName(receipt.id, receipt.kind, true)}>
      <ReceiptTime occurred={receipt.occurred_at} acquired={receipt.created_at} />
      {receipt.reason && <p className="text-sm text-rose-900">{receipt.reason}</p>}
    </ReceiptRow>)}
    {status.pending.map(receipt => <PendingReceiptRow key={receipt.id} token={token} messageId={id} receipt={receipt} />)}
  </ul>;
}

function PendingReceiptRow({ token, messageId, receipt }: { token: string; messageId: string; receipt: PendingReceipt }) {
  return <ReceiptRow token={token} messageId={messageId} receiptId={receipt.id} title={pendingTitles[receipt.kind ?? ""] ?? "Ricevuta da verificare"} filename={fileName(receipt.id, receipt.kind, false)} pending>
    <ReceiptTime occurred={null} acquired={receipt.created_at} />
    <p className="text-sm text-slate-600">Possibile corrispondenza con l’invio. Verifica della firma da completare.</p>
  </ReceiptRow>;
}

/** The same words as in the ZIP of the practice: downloads.py. */
function fileName(id: string, kind: string | null | undefined, verified: boolean) {
  return `ricevuta_${fileKinds[kind ?? ""] ?? "rapporto_del_gestore"}_${id.slice(0, 8)}${verified ? "" : "_da_verificare"}.eml`;
}

type RowProps = { token: string; messageId: string; receiptId: string; title: string; filename: string; pending?: boolean; children: ReactNode };

/** One receipt: to read here, or to keep as the provider signed it. */
function ReceiptRow({ token, messageId, receiptId, title, filename, pending = false, children }: RowProps) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");

  async function download() {
    setError("");
    try {
      const url = URL.createObjectURL(await receiptBlob(token, messageId, receiptId));
      const link = document.createElement("a");
      link.href = url; link.download = filename; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { setError("Download della ricevuta non riuscito."); }
  }

  return <li className="space-y-3 py-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="min-w-0 flex-1 basis-60 break-words">
        <strong className={`block text-sm ${pending ? "text-amber-900" : ""}`}>{title}</strong>
        {children}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-secondary" aria-expanded={open} onClick={() => setOpen(value => !value)}>{open ? "Nascondi" : "Visualizza"}</button>
        <button type="button" className="btn-secondary" onClick={() => void download()}>Scarica originale EML</button>
      </div>
    </div>
    {error && <p role="alert">{error}</p>}
    {open && <ReceiptReader token={token} messageId={messageId} receiptId={receiptId} title={title} />}
  </li>;
}

function ReceiptTime({ occurred, acquired }: { occurred: string | null; acquired: string }) {
  const stamp = occurred ?? acquired;
  return <time dateTime={stamp} className="text-xs text-slate-600">{occurred ? "Esito" : "Acquisita"} · {localTime.format(new Date(stamp))}</time>;
}
