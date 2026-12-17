"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { communications, receiptBlob } from "@/lib/communications-api";
import type { Communication } from "@/types/communications";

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
  const [downloadError, setDownloadError] = useState("");
  const { id, channel } = message;
  useEffect(() => {
    const controller = new AbortController();
    communications<ReceiptStatus>(token, `/messages/${id}/receipt-status`, undefined, "GET", controller.signal)
      .then(result => { if (!controller.signal.aborted) setStatus(result); })
      .catch(() => { if (!controller.signal.aborted) setError("Caricamento delle ricevute non riuscito."); });
    return () => controller.abort();
  }, [token, id]);

  async function download(receipt: Receipt) {
    setDownloadError("");
    try {
      const url = URL.createObjectURL(await receiptBlob(token, id, receipt.id));
      const link = document.createElement("a");
      link.href = url; link.download = `${receipt.id}.eml`; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { setDownloadError("Download della ricevuta non riuscito."); }
  }

  if (error) return <p role="alert">{error}</p>;
  if (!status) return <p role="status">Caricamento ricevute…</p>;
  if (!status.receipts.length && !status.pending.length) return <p className="text-sm text-slate-600">
    {channel === "pec" ? "Nessuna ricevuta PEC acquisita per questo invio." : "Nessun rapporto del gestore disponibile per questo invio."}
  </p>;
  return <>
    {downloadError && <p role="alert">{downloadError}</p>}
    <ul className="divide-y border-t">
      {status.receipts.map(receipt => <li key={receipt.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
        <div className="min-w-0 break-words">
          <strong className="block text-sm">{receiptTitles[receipt.kind] ?? "Rapporto del gestore"}</strong>
          <ReceiptTime occurred={receipt.occurred_at} acquired={receipt.created_at} />
          {receipt.reason && <p className="text-sm text-rose-900">{receipt.reason}</p>}
        </div>
        <button className="btn-secondary" onClick={() => void download(receipt)}>Scarica originale EML</button>
      </li>)}
      {status.pending.map(receipt => <PendingReceiptRow key={receipt.id} receipt={receipt} />)}
    </ul>
  </>;
}

function PendingReceiptRow({ receipt }: { receipt: PendingReceipt }) {
  const title = pendingTitles[receipt.kind ?? ""] ?? "Ricevuta da verificare";
  return <li className="py-2">
    <strong className="block text-sm text-amber-900">{title}</strong>
    <ReceiptTime occurred={null} acquired={receipt.created_at} />
    <p className="text-sm text-slate-600">Possibile corrispondenza con l’invio. Verifica della firma da completare.</p>
  </li>;
}

function ReceiptTime({ occurred, acquired }: { occurred: string | null; acquired: string }) {
  const stamp = occurred ?? acquired;
  return <time dateTime={stamp} className="text-xs text-slate-600">{occurred ? "Esito" : "Acquisita"} · {localTime.format(new Date(stamp))}</time>;
}
