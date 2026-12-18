"use client";

import { useEffect } from "react";

import { AlertBanner } from "@/components/ui/alert-banner";
import { sendSurvey } from "@/lib/riordino-survey-api";
import type { PosteDispatchJobKind, PosteDispatchLotDetail } from "@/types/ruolo-poste-dispatch";
import { PosteLetter } from "./poste-letter";
import { euro, jobLabel, letterCounts } from "./poste-labels";
import { CommandNote, ErrorNote, useCommand, useSurveyResource, type Access } from "./shared";

const POSTE_DRAFTS_URL = "https://corrispondenza.poste.it/col/incorso.do";
const REFRESH_MS = 10_000;

/** Drafts on the same account that INVIA would send together with these. */
function PortalWarnings({ lot }: { lot: PosteDispatchLotDetail }) {
  const foreign = lot.portal_snapshot?.foreign_drafts ?? [];
  const duplicates = lot.portal_snapshot?.duplicate_names ?? [];
  if (foreign.length + duplicates.length === 0) return null;
  return (
    <AlertBanner title="Attenzione prima di premere INVIA">
      {foreign.length > 0 ? <p>Sul sito di Poste ci sono {foreign.length} bozze che non sono di questo gruppo: potrebbero partire anche quelle. {foreign.map((draft) => draft.name).join(", ")}</p> : null}
      {duplicates.length > 0 ? <p>Bozze doppie: {duplicates.join(", ")}. Elimina le copie sul sito di Poste.</p> : null}
    </AlertBanner>
  );
}

type StepsProps = { lot: PosteDispatchLotDetail; canManage: boolean; busy: boolean; onStart: (kind: PosteDispatchJobKind) => void };

function Steps({ lot, canManage, busy, onStart }: StepsProps) {
  const start = (kind: PosteDispatchJobKind, label: string) => (canManage
    ? <button type="button" className="btn-secondary" disabled={busy || lot.active_job !== null} onClick={() => onStart(kind)}>{label}</button>
    : <span className="font-medium">{label}</span>);
  return (
    <ol aria-label="Passi della spedizione" className="space-y-3 text-sm text-gray-800">
      <li className="flex flex-wrap items-center gap-3">1. {start("addresses", "Controlla indirizzi")}</li>
      <li className="flex flex-wrap items-center gap-3">2. {start("drafts", "Crea bozze")}</li>
      <li className="rounded-2xl border border-sky-200 bg-sky-50 p-3 text-sky-950">
        3. Entra nel sito di Poste con l&apos;account <strong>{lot.poste_username}</strong>, apri <a className="underline" href={POSTE_DRAFTS_URL} target="_blank" rel="noopener noreferrer">Verifica e invia</a>, controlla le lettere (totale {euro(lot.priced_total)}) e <strong>premi INVIA</strong>. GAIA non lo fa mai al posto tuo.
      </li>
      <li className="flex flex-wrap items-center gap-3">4. {start("reconcile", "Aggiorna da Poste")} <span className="text-gray-500">per sapere quali lettere sono partite</span></li>
      {lot.counts.cancel_requested ? <li className="flex flex-wrap items-center gap-3">{start("delete", "Elimina bozze annullate")} <span className="text-gray-500">le toglie dal sito di Poste</span></li> : null}
    </ol>
  );
}

type Props = { access: Access; path: string; revision: number; onChanged: () => void };

/** One group of letters. While Poste is being worked on, the page follows it by itself. */
export function PosteLot({ access, path, revision, onChanged }: Props) {
  const { token, canManage } = access;
  const { data: lot, error } = useSurveyResource<PosteDispatchLotDetail>(token, path, revision);
  const command = useCommand();
  const job = lot?.active_job ?? null;
  const working = job !== null;
  useEffect(() => {
    if (!working) return;
    const timer = window.setInterval(onChanged, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [working, onChanged]);
  if (!lot) return error ? <ErrorNote error={error} /> : <p role="status" className="text-sm text-gray-500">Caricamento lettere...</p>;

  const start = (kind: PosteDispatchJobKind) => void command.run(async () => {
    await sendSurvey(token, "POST", `${path}/jobs`, { kind });
    onChanged();
  });
  return (
    <section aria-label={lot.title} className="space-y-4 rounded-2xl border border-gray-200 p-4">
      <div>
        <h4 className="font-semibold text-gray-900">{lot.title}</h4>
        <p className="text-sm text-gray-500">{letterCounts(lot.counts)}</p>
      </div>
      {job ? <p role="status" className="text-sm text-gray-700">In corso: {jobLabel(job.mode)}. La pagina si aggiorna da sola.{job.error_detail ? ` ${job.error_detail}` : ""}</p> : null}
      <ErrorNote error={error} />
      <CommandNote command={command} />
      <PortalWarnings lot={lot} />
      <Steps lot={lot} canManage={canManage} busy={command.busy} onStart={start} />
      <ul aria-label="Lettere" className="space-y-2">
        {lot.items.map((item) => <PosteLetter key={item.id} access={access} path={`${path}/items/${item.id}`} item={item} onChanged={onChanged} />)}
      </ul>
    </section>
  );
}
