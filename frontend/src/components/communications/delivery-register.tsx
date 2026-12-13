"use client";

import Link from "next/link";
import { EditNoticeLink } from "@/components/ruolo/solleciti/edit-notice-link";
import { useEffect, useState } from "react";
import { communications, receiptBlob } from "@/lib/communications-api";
import type { Channel } from "@/types/communications";

type Entry = {
  id: string; created_at: string; message_id: string | null; notice_number: string | null;
  recipient: string | null; sender: string; channel: Channel; state: string;
  editable_notice_id?: string | null; sent_copy?: string | null; can_resend?: boolean; classification?: string; smtp_attempts?: number; error_code?: string | null;
};
type Result = { total: number; items: Entry[] };
type View = "dispatches" | "receipts";
const labels: Record<string, string> = {
  queued: "In coda", sending: "Invio in corso", submitted: "Trasmesso al provider",
  accepted: "Accettazione", delivered: "Consegna", not_delivered: "Mancata consegna",
  failed: "Fallito", uncertain: "Esito incerto", cancelled: "Annullato",
  unverified_pec: "PEC non verificata", unclassified: "Non classificata",
  dsn_delayed: "Consegna ritardata", dsn_delivered: "Consegna email", provider_notice: "Avviso del provider",
};
const errorLabels: Record<string, string> = {
  pdf_access_denied: "Il servizio di invio non ha i permessi per leggere il PDF originale.",
  pdf_missing: "PDF originale non trovato.",
  pdf_unavailable: "PDF sorgente non disponibile.",
  worker_error: "Errore del servizio di invio. Causa specifica non registrata.",
};

function errorLabel(code: string) {
  return errorLabels[code] ?? code;
}

const localTime = new Intl.DateTimeFormat("it-IT", { dateStyle: "short", timeStyle: "medium", timeZone: "Europe/Rome" });
const pageSize = 25;

function RegisterTable({ rows, view, token }: { rows: Entry[]; view: View; token: string }) {
  const [error, setError] = useState("");
  async function download(message: string, receipt: string) {
    setError("");
    try {
      const url = URL.createObjectURL(await receiptBlob(token, message, receipt));
      const link = document.createElement("a");
      link.href = url; link.download = `${receipt}.eml`; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { setError("Download della ricevuta non riuscito."); }
  }
  return <div className="overflow-x-auto">
    {error && <p role="alert">{error}</p>}
    <table className="w-full text-left text-sm"><thead><tr>
      {[view === "dispatches" ? "Accodato il" : "Acquisita il", "Canale / casella", "Avviso", "Destinatario", "Esito", view === "dispatches" ? "Tentativi SMTP" : "Ricevuta"].map(label => <th scope="col" className="p-2" key={label}>{label}</th>)}
    </tr></thead><tbody>{rows.map(row => <tr key={row.id} className="border-t">
      <td className="whitespace-nowrap p-2">{localTime.format(new Date(row.created_at))}</td>
      <td className="p-2"><strong>{row.channel.toUpperCase()}</strong><br />{row.sender}</td>
      <td className="p-2">{row.notice_number ?? "—"}</td><td className="p-2">{row.recipient ?? "—"}</td>
      <td className="p-2"><DeliveryOutcome row={row} /></td>
      <td className="p-2">{view === "dispatches" ? <DispatchResult row={row} /> : <ReceiptAction row={row} download={download} />}</td>
    </tr>)}</tbody></table>
  </div>;
}

function DeliveryOutcome({ row }: { row: Entry }) {
  return <>{labels[row.state] ?? row.state}
    {row.error_code && <small className="block">{errorLabel(row.error_code)}</small>}
    {row.sent_copy && <small className="block">{row.sent_copy === "done" ? "Copia in Inviati archiviata" : "Copia in Inviati da archiviare"}</small>}
  </>;
}

function DispatchResult({ row }: { row: Entry }) {
  return <div className="flex items-center justify-between gap-2">
    {row.smtp_attempts}
    <DispatchActions row={row} />
  </div>;
}

function DispatchActions({ row }: { row: Entry }) {
  return <div className="flex flex-wrap gap-2">
    {row.can_resend && <Link className="btn-secondary" href={`/ruolo/tributi/solleciti/registro/${row.message_id}/reinvia`}>Reinvia</Link>}
    {row.editable_notice_id && <EditNoticeLink itemId={row.editable_notice_id} />}
  </div>;
}

function ReceiptAction({ row, download }: { row: Entry; download: (message: string, receipt: string) => Promise<void> }) {
  if (!row.message_id) return <>Non correlata</>;
  const message = row.message_id;
  return <button className="btn-secondary" onClick={() => void download(message, row.id)}>Scarica EML</button>;
}

function RegisterResults({ token, query, view, page, setPage }: {
  token: string; query: string; view: View; page: number; setPage: (page: number) => void;
}) {
  const [data, setData] = useState<Result | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    communications<Result>(token, `/register?${query}`, undefined, "GET", controller.signal)
      .then(result => { if (!controller.signal.aborted) setData(result); })
      .catch(() => { if (!controller.signal.aborted) setError("Caricamento del registro non riuscito."); });
    return () => controller.abort();
  }, [token, query]);
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p role="status">Caricamento registro…</p>;
  return <>
    <p>{view === "dispatches" ? "Invii" : "Ricevute"} · {data.total}</p>
    {data.items.length ? <RegisterTable rows={data.items} token={token} view={view} /> : <p>Nessun risultato.</p>}
    <nav aria-label="Pagine del registro" className="flex items-center gap-3">
      <button className="btn-secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>Precedente</button>
      <span>Pagina {page} di {Math.max(1, Math.ceil(data.total / pageSize))}</span>
      <button className="btn-secondary" disabled={page * pageSize >= data.total} onClick={() => setPage(page + 1)}>Successiva</button>
    </nav>
  </>;
}

type RegisterProps = {
  token: string; initialView?: View; initialChannel?: string; initialNotice?: string;
};

function registerQuery(view: View, page: number, channel: string, search: { term: string; exact: boolean }) {
  const query = new URLSearchParams({ view, page: String(page), page_size: String(pageSize) });
  query.set(search.exact ? "notice_number" : "q", search.term);
  if (channel) query.set("channel", channel);
  return query.toString();
}

export function DeliveryRegister({ token, initialView = "dispatches", initialChannel = "", initialNotice = "" }: RegisterProps) {
  const [view, setView] = useState<View>(initialView);
  const [channel, setChannel] = useState(initialChannel);
  const [search, setSearch] = useState({ term: initialNotice, exact: Boolean(initialNotice) });
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const query = registerQuery(view, page, channel, search);
  return <section className="space-y-4 rounded-2xl border bg-white p-4">
    <div className="flex flex-wrap items-end gap-3">
      <label>Visualizza<select className="block rounded border p-2" value={view} onChange={event => { setView(event.target.value as View); setPage(1); }}>
        <option value="dispatches">Invii</option><option value="receipts">Ricevute</option></select></label>
      <label>Canale<select className="block rounded border p-2" value={channel} onChange={event => { setChannel(event.target.value); setPage(1); }}>
        <option value="">Tutti</option><option value="pec">PEC</option><option value="email">Email</option></select></label>
      <label>Numero avviso o destinatario<input type="search" maxLength={250} className="block rounded border p-2" value={search.term} onChange={event => { setSearch({ term: event.target.value, exact: false }); setPage(1); }} /></label>
      <button className="btn-secondary" onClick={() => setRefresh(value => value + 1)}>Aggiorna registro</button>
    </div>
    <RegisterResults key={JSON.stringify([token, query, refresh])} query={query} token={token} view={view} page={page} setPage={setPage} />
  </section>;
}
