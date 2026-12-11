"use client";

import { useCallback, useEffect, useState } from "react";
import { communications } from "@/lib/communications-api";
import type { Account, Attachment, CommEvent, Communication } from "@/types/communications";
import { useComposer } from "./use-composer";
import { ComposerForm } from "./composer-form";
import { CommunicationPdfViewer } from "./pdf-viewer";
import { DispatchStatus } from "./dispatch-status";
import { NoticeReceipts } from "./notice-receipts";

type Props = { token: string; message: Communication; accounts: Account[]; canEdit: boolean; onChange: (message: Communication) => void };

export function CommunicationComposer({ token, message, accounts, canEdit, onChange }: Props) {
  const controller = useComposer({ token, message, canEdit, onChange });
  const attachments = <ComposerAttachments token={token} message={message} canReview={canEdit} onRender={controller.onRender} />;
  return <section aria-label="Compositore comunicazione" className="space-y-4">
    <MessageHeading message={message} />
    <NoticeReceipts token={token} message={message} />
    <ComposerForm message={message} accounts={accounts} canEdit={canEdit} controller={controller}>{attachments}</ComposerForm>
    <CommunicationHistory key={message.state} token={token} id={message.id} />
  </section>;
}

export function ComposerAttachments({ token, message, canReview, onRender }: {
  token: string; message: Communication; canReview: boolean; onRender: (id: string, ok: boolean) => void;
}) {
  return <section aria-label="Anteprima allegati PDF" className="min-w-0 space-y-4 border-t pt-4">
    <h3 className="font-semibold">Documento da verificare</h3>
    {message.attachments.map(part => <AttachmentPreview key={`${part.id}:${message.version}`} token={token} message={message} part={part} onRender={onRender} canReview={canReview} />)}
  </section>;
}

function MessageHeading({ message }: { message: Communication }) {
  return <>
    <div className="flex flex-wrap justify-between gap-3"><h2 className="text-xl font-semibold">Componi avviso {message.notice_number} · {message.channel.toUpperCase()}</h2><div role="status" className="flex items-center gap-2"><DispatchStatus channel={message.channel} state={message.state} /><span className="text-sm text-slate-600">Revisione {message.version}</span></div></div>
    {message.eligibility_override && <p className="rounded-lg border border-amber-300 bg-amber-50 p-3"><strong>Invio confermato nonostante gli avvisi</strong><span className="block empty:hidden">{message.eligibility_override.reason}</span></p>}
  </>;
}

function AttachmentPreview({ token, message, part, onRender, canReview }: { token: string; message: Communication; part: Attachment; onRender: (id: string, ok: boolean) => void; canReview: boolean }) {
  const callback = useCallback((ok: boolean) => onRender(part.id, ok), [part.id, onRender]);
  return <CommunicationPdfViewer token={token} messageId={message.id} version={message.version} part={part} onRendered={callback} canReview={canReview} pixelBudget={64_000_000 / message.attachments.length} />;
}

function CommunicationHistory({ token, id }: { token: string; id: string }) {
  const [history, setHistory] = useState<{ events: CommEvent[]; error: string }>({ events: [], error: "" });
  useEffect(() => {
    let disposed = false;
    communications<CommEvent[]>(token, `/messages/${id}/events`)
      .then(events => { if (!disposed) setHistory({ events, error: "" }); })
      .catch((error: Error) => { if (!disposed) setHistory((current) => ({ ...current, error: error.message })); });
    return () => { disposed = true; };
  }, [token, id]);
  return <section aria-label="Storico comunicazione" className="rounded-2xl border bg-white p-4">
    <h3 className="font-semibold">Eventi ed evidenze tecniche</h3>
    {history.error && <p role="alert">{history.error}</p>}
    <ol className="my-3 max-h-64 overflow-auto text-sm">{history.events.map((event) => <li key={event.id}>{event.created_at} · {event.kind} · {JSON.stringify(event.detail)}</li>)}</ol>
  </section>;
}
