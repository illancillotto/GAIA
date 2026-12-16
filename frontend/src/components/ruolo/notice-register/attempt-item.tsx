"use client";

import type { RegisterAttempt } from "@/types/notice-register";
import { MutationForm, type MutationContext } from "./mutation-form";
import { Field } from "./presentation";

function CancelAttempt({ documentId, attemptId, context }: { documentId: string; attemptId: string; context: MutationContext }) {
  return <details className="space-y-3">
    <summary className="cursor-pointer font-medium text-rose-800">Annulla spedizione registrata per errore</summary>
    <MutationForm {...context} path={`/${documentId}/invii/${attemptId}/annulla`} method="POST" title="Annulla spedizione"
      buildData={(form) => ({ confirmed: form.get("confirmed") === "on" })}>
      <p className="text-sm text-gray-600 sm:col-span-2">La riga non viene cancellata: resta nello storico come annullata, con data, operatore e motivazione. Non conta piu come spedizione e libera la raccomandata. Le evidenze collegate restano. Se la notifica perfezionata si basa su questa spedizione, rivedi prima la notifica.</p>
      <Field label="Confermo che la spedizione non riguarda questo documento"><input name="confirmed" type="checkbox" required /></Field>
    </MutationForm>
  </details>;
}

export function AttemptItem({ entry, documentId, context }: { entry: RegisterAttempt; documentId: string; context?: MutationContext }) {
  const cancelled = Boolean(entry.cancelled_at);
  return <article className="space-y-2 border-b border-gray-200 py-3">
    {cancelled && <p><span className="rounded bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-900">Annullata</span></p>}
    <div className={cancelled ? "text-gray-500 line-through" : undefined}>
      <p>{entry.channel} | {entry.tracking_code ?? "Tracking assente"}</p>
      <p>{entry.sent_at ?? "Data invio assente"} | {entry.source_system}</p>
    </div>
    {cancelled
      ? <p className="text-sm">Annullata il {entry.cancelled_at} da {entry.cancelled_by_name ?? `operatore #${entry.cancelled_by}`}: {entry.cancellation_reason}</p>
      : <p>Un invio non e una prova di notifica.</p>}
    {!cancelled && context && <CancelAttempt documentId={documentId} attemptId={entry.id} context={context} />}
  </article>;
}
