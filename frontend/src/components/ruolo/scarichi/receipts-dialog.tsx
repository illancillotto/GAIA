"use client";

import Link from "next/link";
import { useState } from "react";

import { ReceiptList } from "@/components/communications/notice-receipts";
import type { DeliveryMessage, NoticeDelivery, ScarichiNotice } from "@/types/ruolo-scarichi";
import { messagePath } from "./notice-dispatch";
import { useDialog } from "./notice-preview";
import { hasLeft, messageBadge } from "./pec-status";
import { ErrorNote, useResource } from "./shared";

type Props = { token: string; notice: ScarichiNotice; onClose: () => void };

/** «Ricevute»: the PECs of a notice that have left and what the provider answered, without leaving the list. */
export function ReceiptsDialog({ token, notice, onClose }: Props) {
  const [refresh, setRefresh] = useState(0);
  const { data, error } = useResource<NoticeDelivery>(token, `/notices/${notice.id}/delivery`, refresh);
  useDialog(onClose);
  const sent = data && [...data.channels.pec, ...data.channels.email].filter((item) => hasLeft(item.outcome)).reverse();
  return <div className="fixed inset-0 z-[70] !mt-0 flex items-center justify-center bg-black/45 p-2 sm:p-4" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div role="dialog" aria-modal="true" aria-label={`Ricevute ${notice.name}`} className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-[22px] border border-gray-200 bg-white shadow-2xl">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-gray-100 px-5 py-4">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold text-slate-900">{notice.name}</h2>
          <p className="text-sm text-slate-600">Ricevute dell&apos;avviso n. {notice.notice_number} · prot. {notice.protocol_reference}</p>
        </div>
        <div className="flex gap-2">
          <button type="button" className="btn-secondary" onClick={() => setRefresh((value) => value + 1)}>Aggiorna</button>
          <button type="button" className="btn-primary" autoFocus onClick={onClose}>Chiudi</button>
        </div>
      </header>
      <div className="space-y-4 overflow-auto p-5">
        <ErrorNote error={error} />
        {!sent && !error && <p role="status" className="text-sm text-slate-600">Caricamento delle ricevute…</p>}
        {sent?.length === 0 && <p className="text-sm text-slate-600">Nessuna PEC ancora inviata per questo avviso.</p>}
        {sent?.map((item) => <SentMessage key={item.id} token={token} item={item} refresh={refresh} />)}
      </div>
    </div>
  </div>;
}

function SentMessage({ token, item, refresh }: { token: string; item: DeliveryMessage; refresh: number }) {
  const [label, tone] = messageBadge(item.outcome);
  return <section aria-label={`PEC a ${item.recipient}`} className="space-y-3 rounded-xl border border-slate-200 p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="min-w-0 break-all font-semibold">{item.recipient}</h3>
      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${tone}`}>{label}</span>
    </div>
    <ReceiptList key={`${item.outcome}:${refresh}`} token={token} message={item} />
    <Link className="inline-block text-sm font-medium text-[#1D4E35] underline" href={messagePath(item.id)} target="_blank">Apri la pagina della PEC</Link>
  </section>;
}
