"use client";

import { useState } from "react";
import type { RegisterAttempt, RegisterAudit, RegisterEvidence, RegisterPage } from "@/types/notice-register";
import { AttemptItem } from "./attempt-item";
import { FILES_SOURCE } from "./import-client";
import type { MutationContext } from "./mutation-form";
import { PdfPreview } from "./pdf-preview";
import { JsonDetails, Pagination, panelClass, ReadState } from "./presentation";
import { useRegisterResource } from "./use-register-resource";

type TimelineKind = "evidenze" | "invii" | "storico";
type TimelineEntry = RegisterEvidence | RegisterAttempt | RegisterAudit;

const KINDS: Record<string, string> = { atto_pdf: "PDF dell'atto", cartolina_ar: "Cartolina di ritorno", spedizione_da_distinta: "Spedizione da distinta" };

function EvidenceItem({ entry, token, documentId }: { entry: RegisterEvidence; token: string; documentId: string }) {
  return <article className="space-y-2 border-b border-gray-200 py-3">
    <p>{KINDS[entry.kind] ?? entry.kind} | {entry.occurred_on ?? "Data assente"} | {entry.source_system}</p>
    {entry.attempt_cancelled && <p className="text-sm text-rose-800">Legata a una spedizione annullata: non vale come prova di quella spedizione.</p>}<p className="break-words">{entry.reference}</p>
    <p className="break-all">ID evidenza per la valutazione: <code>{entry.id}</code></p><JsonDetails title="Evidenza originale" value={entry.original_json} />
    {entry.source_system === FILES_SOURCE && <PdfPreview token={token} path={`/${documentId}/evidenze/${entry.id}/file`} name={entry.reference} />}
  </article>;
}

function TimelineItem({ entry, token, documentId, context, editable }: { entry: TimelineEntry; token: string; documentId: string; context?: MutationContext; editable?: boolean }) {
  if ("action" in entry) return <article className="space-y-2 border-b border-gray-200 py-3">
    <p>Versione {entry.version} | {entry.action} | Operatore #{entry.actor_id}</p><p>{entry.created_at}</p><p>{entry.reason}</p>
    <JsonDetails title="Valori precedenti" value={entry.before_json} /><JsonDetails title="Valori successivi" value={entry.after_json} />
  </article>;
  if ("kind" in entry) return <EvidenceItem entry={entry} token={token} documentId={documentId} />;
  return <AttemptItem entry={entry} documentId={documentId} context={editable ? context : undefined} />;
}

function TimelinePage({ token, documentId, kind, context, editable }: { token: string; documentId: string; kind: TimelineKind; context?: MutationContext; editable?: boolean }) {
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const resource = useRegisterResource<RegisterPage<TimelineEntry>>(token, `/${documentId}/${kind}?page=${page}&page_size=10`, revision);
  return <div className="mt-3 text-sm">
    <button className="btn-secondary" onClick={() => setRevision(revision + 1)}>Ricarica eventi</button>
    <ReadState loading={resource.loading} error={resource.error} />
    {resource.data && <>
      {resource.data.items.length === 0 && <p className="py-3">Nessun evento registrato.</p>}
      {resource.data.items.map((entry) => <TimelineItem key={entry.id} entry={entry} token={token} documentId={documentId} context={context} editable={editable} />)}
      <Pagination page={page} pageSize={10} total={resource.data.total} onPage={setPage} />
    </>}
  </div>;
}

export function RegisterTimeline({ token, documentId, context, editable }: { token: string; documentId: string; context?: MutationContext; editable?: boolean }) {
  const [kind, setKind] = useState<TimelineKind>("evidenze");
  return <section aria-label="Eventi del documento" className={panelClass}>
    <h3 className="mb-3 text-lg font-semibold">Evidenze, invii e storico</h3>
    <div className="flex flex-wrap gap-2">{(["evidenze", "invii", "storico"] as const).map((value) => <button key={value} className="btn-secondary" aria-pressed={kind === value} onClick={() => setKind(value)}>{value}</button>)}</div>
    <TimelinePage key={kind} token={token} documentId={documentId} kind={kind} context={context} editable={editable} />
  </section>;
}
