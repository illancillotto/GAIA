"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";

import { createCaseActions } from "@/app/operazioni/pratiche/[id]/pratica-detail-actions";
import {
  formatCaseDate,
  PraticaActionsPanel,
  PraticaClassificationPanel,
  PraticaOperatorPathPanel,
  PraticaWorkflowPanel,
} from "@/app/operazioni/pratiche/[id]/pratica-detail-panels";
import { usePraticaDetailState } from "@/app/operazioni/pratiche/[id]/use-pratica-detail-state";
import { createAttachmentPreviewActions } from "@/components/operazioni/attachment-preview-actions";
import { OperazioniAttachmentPreviewDialog } from "@/components/operazioni/attachment-preview-dialog";
import {
  OperazioniBreadcrumb,
  OperazioniCollectionPanel,
  OperazioniDetailHero,
  OperazioniHeroNotice,
} from "@/components/operazioni/collection-layout";
import { OperazioniModulePage } from "@/components/operazioni/operazioni-module-page";

const statusLabels: Record<string, string> = {
  open: "Aperta",
  assigned: "Assegnata",
  acknowledged: "Presa in carico",
  in_progress: "In lavorazione",
  resolved: "Risolto",
  closed: "Chiusa",
  cancelled: "Annullata",
  reopened: "Riaperta",
};

const statusTone: Record<string, string> = {
  open: "bg-sky-50 text-sky-700",
  assigned: "bg-indigo-50 text-indigo-700",
  acknowledged: "bg-purple-50 text-purple-700",
  in_progress: "bg-amber-50 text-amber-700",
  resolved: "bg-emerald-50 text-emerald-700",
  closed: "bg-gray-100 text-gray-600",
  cancelled: "bg-rose-50 text-rose-700",
  reopened: "bg-orange-50 text-orange-700",
};

function PraticaDetailContent({ caseId, currentUserId, context }: { caseId: string; currentUserId: number; context: string | null }) {
  const state = usePraticaDetailState(caseId);
  const previewActions = createAttachmentPreviewActions(state);
  const caseActions = createCaseActions(state, caseId, currentUserId);

  if (state.loading) {
    return <p className="text-sm text-gray-500">Caricamento pratica in corso...</p>;
  }

  if (state.error || !state.caseData) {
    return (
      <article className="panel-card">
        <p className="text-sm font-medium text-red-700">{state.error || "Pratica non trovata"}</p>
      </article>
    );
  }

  const sourceReportId = String((state.caseData.source_report as Record<string, unknown> | undefined)?.id ?? "");

  return (
    <div className="page-stack">
      <OperazioniBreadcrumb
        items={[
          { label: "Operazioni", href: "/operazioni" },
          { label: "Pratiche", href: "/operazioni/pratiche" },
          { label: String(state.caseData.case_number ?? "Dettaglio") },
        ]}
      />

      <OperazioniDetailHero
        eyebrow="Case workflow"
        title={String(state.caseData.title ?? "Pratica")}
        description={String(state.caseData.description ?? "Scheda pratica con stato corrente, classificazione e cronologia eventi operativi.")}
        status={statusLabels[String(state.caseData.status)] || String(state.caseData.status)}
        statusTone={statusTone[String(state.caseData.status)] || "bg-gray-100 text-gray-600"}
      >
        <OperazioniHeroNotice
          title="Segnalazione sorgente"
          description={String((state.caseData.source_report as Record<string, unknown>)?.report_number ?? "Nessuna segnalazione collegata.")}
        />
      </OperazioniDetailHero>

      <PraticaClassificationPanel caseData={state.caseData} />

      <PraticaOperatorPathPanel sourceReportId={sourceReportId} context={context} />

      <OperazioniCollectionPanel
        title="Cronologia eventi"
        description="Timeline completa degli eventi registrati sulla pratica."
        count={state.events.length}
      >

        {state.events.length === 0 ? (
          <p className="text-sm text-gray-500">Nessun evento registrato.</p>
        ) : (
          <div className="space-y-3">
            {state.events.map((event, idx) => (
              <div key={idx} className="flex gap-3 text-sm">
                <div className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-gray-400" />
                <div>
                  <p className="font-medium text-gray-700">{String(event.event_type)}</p>
                  <p className="text-xs text-gray-500">
                    {formatCaseDate(event.event_at, "")}
                    {event.note ? ` — ${String(event.note)}` : ""}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </OperazioniCollectionPanel>

      <PraticaWorkflowPanel
        caseData={state.caseData}
        attachments={state.attachments}
        openAttachmentPreview={previewActions.openAttachmentPreview}
        setError={state.setError}
      />

      <PraticaActionsPanel
        caseData={state.caseData}
        actionNote={state.actionNote}
        setActionNote={state.setActionNote}
        isSubmitting={state.isSubmitting}
        runCaseAction={caseActions.runCaseAction}
      />

      <div className="flex flex-wrap gap-3">
        <Link href="/operazioni/pratiche" className="btn-secondary">
          Torna alla lista pratiche
        </Link>
        {context === "miniapp" ? (
          <Link href="/operazioni/miniapp/liste" className="btn-secondary">
            Liste personali
          </Link>
        ) : null}
      </div>
      <OperazioniAttachmentPreviewDialog
        open={state.previewState != null}
        title={state.previewState?.title ?? "Anteprima allegato"}
        url={state.previewState?.url ?? null}
        mimeType={state.previewState?.mimeType ?? null}
        textContent={state.previewState?.textContent ?? null}
        onClose={previewActions.closePreview}
      />
    </div>
  );
}

export default function PraticaDetailPage() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const context = searchParams.get("context");
  return (
    <OperazioniModulePage
      title="Dettaglio pratica"
      description="Stato, assegnazioni e timeline della pratica."
      breadcrumb={`ID ${params.id}`}
    >
      {({ currentUser }) => <PraticaDetailContent caseId={params.id} currentUserId={currentUser.id} context={context} />}
    </OperazioniModulePage>
  );
}
