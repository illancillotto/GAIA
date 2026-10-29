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
import { createReport, getReportCategories, getReportSeverities, getTeams, getVehicles } from "@/features/operazioni/api/client";
import { generateDraftId, markDraftPending, saveDraft } from "@/features/operazioni/utils/offline-drafts";
import { errorMessageOr } from "@/lib/presentation";

import { asLookupItems, type LookupItem, LookupSelect } from "./lookup-select";

const connectionCopy = {
  online: {
    status: "Online",
    tone: "bg-emerald-50 text-emerald-700",
    notice: "La segnalazione genera subito la pratica interna correlata.",
    submitLabel: "Invia segnalazione",
  },
  offline: {
    status: "Offline",
    tone: "bg-amber-50 text-amber-700",
    notice: "La segnalazione verra salvata come bozza locale in attesa di sincronizzazione.",
    submitLabel: "Salva bozza offline",
  },
};

function NuovaSegnalazioneContent() {
  const [categories, setCategories] = useState<LookupItem[]>([]);
  const [severities, setSeverities] = useState<LookupItem[]>([]);
  const [teams, setTeams] = useState<LookupItem[]>([]);
  const [vehicles, setVehicles] = useState<LookupItem[]>([]);
  const [categoryId, setCategoryId] = useState("");
  const [severityId, setSeverityId] = useState("");
  const [teamId, setTeamId] = useState("");
  const [vehicleId, setVehicleId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [isOnline, setIsOnline] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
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
    async function loadLookups() {
      try {
        const [categoryData, severityData, teamsData, vehiclesData] = await Promise.all([
          getReportCategories(),
          getReportSeverities(),
          getTeams().catch(() => []),
          getVehicles({ page_size: "100" }).catch(() => ({ items: [] })),
        ]);
        setCategories(asLookupItems(categoryData));
        setSeverities(asLookupItems(severityData));
        setTeams(asLookupItems(teamsData));
        setVehicles(asLookupItems((vehiclesData as { items?: unknown }).items));
      } catch (loadError) {
        setError(errorMessageOr(loadError, "Errore caricamento lookup"));
      }
    }
    void loadLookups();
  }, []);

  const connection = isOnline ? connectionCopy.online : connectionCopy.offline;
  const reportReferences = { category_id: categoryId, severity_id: severityId, team_id: teamId || null, vehicle_id: vehicleId || null };

  async function saveOfflineDraft() {
    const draftId = generateDraftId();
    await saveDraft({
      id: draftId,
      type: "report",
      data: { ...reportReferences, title, description: description || null },
    });
    await markDraftPending(draftId);
    setFeedback("Segnalazione salvata in bozza locale e marcata per sincronizzazione.");
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setFeedback(null);
    if (!categoryId || !severityId || !title.trim()) {
      setError("Compila categoria, gravità e titolo.");
      return;
    }
    if (!isOnline) {
      await saveOfflineDraft();
      return;
    }
    try {
      setIsSubmitting(true);
      const response = await createReport({ ...reportReferences, title: title.trim(), description: description.trim() || null });
      const reportNumber = String(((response as { report?: { report_number?: string } }).report?.report_number) ?? "");
      setFeedback(`Segnalazione creata ${reportNumber}.`);
      setCategoryId("");
      setSeverityId("");
      setTeamId("");
      setVehicleId("");
      setTitle("");
      setDescription("");
    } catch (submitError) {
      setError(errorMessageOr(submitError, "Errore creazione segnalazione"));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="page-stack">
      <OperazioniBreadcrumb items={[{ label: "Operazioni", href: "/operazioni" }, { label: "Mini-app", href: "/operazioni/miniapp" }, { label: "Nuova segnalazione" }]} />
      <OperazioniDetailHero eyebrow="Field report" title="Nuova segnalazione dal campo" description="Crea una segnalazione con il minimo set di metadati per generare subito la pratica interna o salvarla offline." status={connection.status} statusTone={connection.tone}>
        <OperazioniHeroNotice title="Esito atteso" description={connection.notice} />
      </OperazioniDetailHero>
      <OperazioniCollectionPanel title="Nuova segnalazione" description="Categoria, gravità, contesto operativo e descrizione sintetica del problema." count={categories.length}>
        <form className="grid gap-4" onSubmit={(event) => void handleSubmit(event)}>
          <div className="grid gap-4 md:grid-cols-2">
            <LookupSelect label="Categoria" placeholder="Seleziona categoria" value={categoryId} onChange={setCategoryId} items={categories} />
            <LookupSelect label="Gravità" placeholder="Seleziona gravità" value={severityId} onChange={setSeverityId} items={severities} />
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <LookupSelect label="Team" placeholder="Nessun team" value={teamId} onChange={setTeamId} items={teams} />
            <LookupSelect label="Mezzo" placeholder="Nessun mezzo" value={vehicleId} onChange={setVehicleId} items={vehicles} />
          </div>
          <label className="block">
            <span className="label-caption">Titolo</span>
            <input className="form-control mt-2" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Titolo segnalazione" />
          </label>
          <label className="block">
            <span className="label-caption">Descrizione</span>
            <textarea className="form-control mt-2 min-h-32" value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Descrivi il problema rilevato sul campo" />
          </label>
          {error ? <p className="text-sm text-red-700">{error}</p> : null}
          {feedback ? <p className="text-sm text-emerald-700">{feedback}</p> : null}
          <div className="flex flex-wrap gap-3">
            <button type="submit" className="btn-primary" disabled={isSubmitting}>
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

export default function MiniAppNuovaSegnalazionePage() {
  return (
    <OperazioniModulePage title="Nuova segnalazione" description="Creazione rapida di una segnalazione dal campo." breadcrumb="Mini-app">
      {() => <NuovaSegnalazioneContent />}
    </OperazioniModulePage>
  );
}
