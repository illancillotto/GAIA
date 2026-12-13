"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";

import { createGpsViewerActions } from "@/app/operazioni/attivita/[id]/attivita-detail-actions";
import {
  AttivitaDetailDialogs,
  AttivitaMetadataPanel,
  AttivitaReviewPanel,
  AttivitaTrackingPanel,
  type LinkedMeterReadingSummary,
} from "@/app/operazioni/attivita/[id]/attivita-detail-sections";
import { useAttivitaDetailState } from "@/app/operazioni/attivita/[id]/use-attivita-detail-state";
import { createAttachmentPreviewActions } from "@/components/operazioni/attachment-preview-actions";
import {
  OperazioniBreadcrumb,
  OperazioniCollectionPanel,
  OperazioniDetailHero,
  OperazioniHeroNotice,
} from "@/components/operazioni/collection-layout";
import { OperazioniModulePage } from "@/components/operazioni/operazioni-module-page";

const statusLabels: Record<string, string> = {
  draft: "Bozza",
  in_progress: "In corso",
  submitted: "Inviata",
  under_review: "In revisione",
  approved: "Approvata",
  rejected: "Respinta",
};

const statusTone: Record<string, string> = {
  draft: "bg-gray-100 text-gray-600",
  in_progress: "bg-sky-50 text-sky-700",
  submitted: "bg-amber-50 text-amber-700",
  under_review: "bg-purple-50 text-purple-700",
  approved: "bg-emerald-50 text-emerald-700",
  rejected: "bg-rose-50 text-rose-700",
};

function asLinkedMeterReading(value: unknown): LinkedMeterReadingSummary | null {
  if (!value || typeof value !== "object") return null;
  if (typeof (value as { id?: unknown }).id !== "string") return null;
  if (typeof (value as { punto_consegna?: unknown }).punto_consegna !== "string") return null;
  return value as LinkedMeterReadingSummary;
}

function AttivitaDetailContent({ activityId, context }: { activityId: string; context: string | null }) {
  const state = useAttivitaDetailState(activityId);
  const previewActions = createAttachmentPreviewActions(state);
  const gpsActions = createGpsViewerActions(state, activityId);

  if (state.loading) {
    return <p className="text-sm text-gray-500">Caricamento attività in corso...</p>;
  }

  if (state.error || !state.activity) {
    return (
      <article className="panel-card">
        <p className="text-sm font-medium text-red-700">{state.error || "Attività non trovata"}</p>
      </article>
    );
  }

  const linkedMeterReading = asLinkedMeterReading(state.activity.linked_meter_reading);

  return (
    <div className="page-stack">
      <OperazioniBreadcrumb
        items={[
          { label: "Operazioni", href: "/operazioni" },
          { label: "Attivita", href: "/operazioni/attivita" },
          { label: `ID ${String(state.activity.id).slice(0, 8)}` },
        ]}
      />

      <OperazioniDetailHero
        eyebrow="Workflow operatori"
        title={`Attivita ${String(state.activity.id).slice(0, 8)}…`}
        description="Scheda di presidio per tempi, stato, note operative e prossimi blocchi applicativi ancora da completare."
        status={statusLabels[String(state.activity.status)] || String(state.activity.status)}
        statusTone={statusTone[String(state.activity.status)] || "bg-gray-100 text-gray-600"}
      >
        <OperazioniHeroNotice
          title="Lettura rapida"
          description={
            linkedMeterReading
              ? `Attività mobile collegata al contatore ${linkedMeterReading.punto_consegna}${linkedMeterReading.lettura_finale ? ` con lettura ${linkedMeterReading.lettura_finale}` : ""}.`
              : state.activity.operator_user_id
                ? `Assegnata all'operatore ${String(state.activity.operator_user_id)}.`
                : "Operatore non valorizzato."
          }
        />
      </OperazioniDetailHero>

      <AttivitaMetadataPanel activity={state.activity} linkedMeterReading={linkedMeterReading} />

      <OperazioniCollectionPanel
        title="Percorso operatore"
        description="Azioni rapide per restare nel flusso mini-app quando il dettaglio è aperto dal workset personale."
        count={context === "miniapp" ? 3 : 2}
      >
        <div className="flex flex-wrap gap-3">
          {String(state.activity.status) === "in_progress" ? (
            <Link href="/operazioni/miniapp/attivita/chiusura" className="btn-primary">
              Vai a chiusura attività
            </Link>
          ) : null}
          {context === "miniapp" ? (
            <Link href="/operazioni/miniapp/liste" className="btn-secondary">
              Torna a liste personali
            </Link>
          ) : null}
          <Link href="/operazioni/miniapp" className="btn-secondary">
            Apri mini-app
          </Link>
        </div>
      </OperazioniCollectionPanel>

      <div className="grid gap-6 sm:grid-cols-2">
        <AttivitaTrackingPanel activity={state.activity} gpsSummary={state.gpsSummary} openGpsViewer={gpsActions.openGpsViewer} />
        <AttivitaReviewPanel
          activity={state.activity}
          attachments={state.attachments}
          openAttachmentPreview={previewActions.openAttachmentPreview}
          setError={state.setError}
        />
      </div>

      <div className="flex flex-wrap gap-3">
        <Link href="/operazioni/attivita" className="btn-secondary">
          Torna alla lista attività
        </Link>
        {context === "miniapp" ? (
          <Link href="/operazioni/miniapp/liste" className="btn-secondary">
            Liste personali
          </Link>
        ) : null}
      </div>
      <AttivitaDetailDialogs
        activity={state.activity}
        previewState={state.previewState}
        closePreview={previewActions.closePreview}
        gpsViewer={state.gpsViewer}
        gpsViewerOpen={state.gpsViewerOpen}
        setGpsViewerOpen={state.setGpsViewerOpen}
      />
    </div>
  );
}

export default function AttivitaDetailPage() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const context = searchParams.get("context");
  return (
    <OperazioniModulePage
      title="Dettaglio attività"
      description="Stato, tempi e metadati dell’attività operatore."
      breadcrumb={`ID ${params.id}`}
    >
      {() => <AttivitaDetailContent activityId={params.id} context={context} />}
    </OperazioniModulePage>
  );
}
