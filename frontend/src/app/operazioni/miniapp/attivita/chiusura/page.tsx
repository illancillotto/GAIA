"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import {
  OperazioniBreadcrumb,
  OperazioniCollectionPanel,
  OperazioniDetailHero,
  OperazioniHeroNotice,
} from "@/components/operazioni/collection-layout";
import { OperazioniModulePage } from "@/components/operazioni/operazioni-module-page";
import { getActivities, stopActivity } from "@/features/operazioni/api/client";
import { generateDraftId, markDraftPending, saveDraft } from "@/features/operazioni/utils/offline-drafts";
import { errorMessageOr } from "@/lib/presentation";

import { type ActivityItem, OpenActivitiesPanel } from "./open-activities-panel";

const connectionCopy = {
  online: {
    status: "Online",
    tone: "bg-emerald-50 text-emerald-700",
    notice: "La chiusura verrà inviata subito al backend.",
    submitLabel: "Chiudi attività",
  },
  offline: {
    status: "Offline",
    tone: "bg-amber-50 text-amber-700",
    notice: "La chiusura verrà salvata come bozza locale in attesa di sincronizzazione.",
    submitLabel: "Salva bozza offline",
  },
};

function ChiudiAttivitaContent({ currentUserId }: { currentUserId: number }) {
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [textNote, setTextNote] = useState("");
  const [submitForReview, setSubmitForReview] = useState(true);
  const [isOnline, setIsOnline] = useState(true);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const syncStatus = () => setIsOnline(window.navigator.onLine);
    syncStatus();
    window.addEventListener("online", syncStatus);
    window.addEventListener("offline", syncStatus);
    return () => {
      window.removeEventListener("online", syncStatus);
      window.removeEventListener("offline", syncStatus);
    };
  }, []);

  useEffect(() => {
    async function loadActivities() {
      try {
        const data = await getActivities({ page_size: "50", status: "in_progress", operator_user_id: String(currentUserId) });
        const items = Array.isArray((data as { items?: ActivityItem[] }).items) ? ((data as { items: ActivityItem[] }).items) : [];
        setActivities(items);
        if (items[0]) setSelectedId(items[0].id);
      } catch (loadError) {
        setError(errorMessageOr(loadError, "Errore caricamento attività in corso"));
      } finally {
        setIsLoading(false);
      }
    }
    void loadActivities();
  }, [currentUserId]);

  function stopPayload() {
    return { ended_at: new Date().toISOString(), text_note: textNote || null, submit_for_review: submitForReview };
  }

  async function saveOfflineDraft() {
    const draftId = generateDraftId();
    await saveDraft({
      id: draftId,
      type: "activity",
      data: { activity_id: selectedId, ...stopPayload(), action: "stop" },
    });
    await markDraftPending(draftId);
    setFeedback("Chiusura attività salvata come bozza locale.");
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setFeedback(null);
    if (!selectedId) {
      setError("Seleziona un'attività da chiudere.");
      return;
    }
    if (!isOnline) {
      await saveOfflineDraft();
      return;
    }
    try {
      setIsSubmitting(true);
      await stopActivity(selectedId, stopPayload());
      setFeedback("Attività chiusa correttamente.");
    } catch (submitError) {
      setError(errorMessageOr(submitError, "Errore chiusura attività"));
    } finally {
      setIsSubmitting(false);
    }
  }

  const connection = isOnline ? connectionCopy.online : connectionCopy.offline;

  return (
    <div className="page-stack">
      <OperazioniBreadcrumb items={[{ label: "Operazioni", href: "/operazioni" }, { label: "Mini-app", href: "/operazioni/miniapp" }, { label: "Chiudi attività" }]} />
      <OperazioniDetailHero eyebrow="Quick stop" title="Chiusura attività in corso" description="Seleziona una delle attività ancora aperte e registra la chiusura con nota finale e invio in revisione." status={connection.status} statusTone={connection.tone}>
        <OperazioniHeroNotice title="Stato coda" description={connection.notice} />
      </OperazioniDetailHero>
      <OpenActivitiesPanel activities={activities} isLoading={isLoading} selectedId={selectedId} onSelect={setSelectedId} />
      <OperazioniCollectionPanel title="Conferma chiusura" description="Nota finale e scelta di invio in revisione o salvataggio come bozza." count={selectedId ? 1 : 0}>
        <form className="grid gap-4" onSubmit={(event) => void handleSubmit(event)}>
          <label className="block">
            <span className="label-caption">Nota finale</span>
            <textarea className="form-control mt-2 min-h-28" value={textNote} onChange={(event) => setTextNote(event.target.value)} placeholder="Descrivi l'esito dell'attività" />
          </label>
          <label className="flex items-center gap-3 rounded-2xl border border-[#e6ebe5] bg-[#fbfcfa] px-4 py-3 text-sm text-gray-700">
            <input type="checkbox" checked={submitForReview} onChange={(event) => setSubmitForReview(event.target.checked)} />
            Invia per revisione al termine della chiusura
          </label>
          {error ? <p className="text-sm text-red-700">{error}</p> : null}
          {feedback ? <p className="text-sm text-emerald-700">{feedback}</p> : null}
          <div className="flex flex-wrap gap-3">
            <button type="submit" className="btn-primary" disabled={isSubmitting || !selectedId}>
              {isSubmitting ? "Invio..." : connection.submitLabel}
            </button>
            <Link href="/operazioni/miniapp/bozze" className="btn-secondary">
              Apri bozze locali
            </Link>
          </div>
        </form>
      </OperazioniCollectionPanel>
    </div>
  );
}

export default function MiniAppChiudiAttivitaPage() {
  return (
    <OperazioniModulePage title="Chiudi attività" description="Chiusura rapida delle attività in corso dalla mini-app." breadcrumb="Mini-app">
      {({ currentUser }) => <ChiudiAttivitaContent currentUserId={currentUser.id} />}
    </OperazioniModulePage>
  );
}
