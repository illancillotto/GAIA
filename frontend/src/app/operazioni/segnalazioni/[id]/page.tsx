"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";

import { OperazioniAttachmentPreviewDialog } from "@/components/operazioni/attachment-preview-dialog";
import {
  OperazioniBreadcrumb,
  OperazioniDetailHero,
  OperazioniHeroNotice,
} from "@/components/operazioni/collection-layout";
import { OperazioniModulePage } from "@/components/operazioni/operazioni-module-page";

import { miniappContextQuery, textOr } from "./report-detail-format";
import { ReportContextPanel, ReportMetadataPanel, ReportOperatorPathPanel } from "./report-detail-sections";
import { createReportDetailActions, useReportDetailData } from "./use-report-detail-data";

function SegnalazioneDetailContent({ reportId, context }: { reportId: string; context: string | null }) {
  const detail = useReportDetailData(reportId);
  const actions = createReportDetailActions(detail);

  if (detail.loading) {
    return <p className="text-sm text-gray-500">Caricamento segnalazione in corso...</p>;
  }

  if (detail.error || !detail.report) {
    return (
      <article className="panel-card">
        <p className="text-sm font-medium text-red-700">{detail.error || "Segnalazione non trovata"}</p>
      </article>
    );
  }

  const caseHref = `/operazioni/pratiche/${detail.report.internal_case_id as string}${miniappContextQuery(context)}`;

  return (
    <div className="page-stack">
      <OperazioniBreadcrumb
        items={[
          { label: "Operazioni", href: "/operazioni" },
          { label: "Segnalazioni", href: "/operazioni/segnalazioni" },
          { label: textOr(detail.report.report_number, "Dettaglio") },
        ]}
      />

      <OperazioniDetailHero
        eyebrow="Field report"
        title={textOr(detail.report.title, "Segnalazione")}
        description="Scheda di lettura rapida per numero segnalazione, stato corrente e collegamento alla pratica interna."
        status={textOr(detail.report.status, "submitted")}
        statusTone="bg-amber-50 text-amber-700"
      >
        {detail.report.internal_case_id != null ? (
          <OperazioniHeroNotice
            title="Pratica collegata"
            description={`La segnalazione e gia agganciata alla pratica ${String(detail.report.internal_case_id)}.`}
          />
        ) : (
          <OperazioniHeroNotice
            title="Da collegare"
            description="Questa segnalazione non risulta ancora agganciata a una pratica interna."
          />
        )}
      </OperazioniDetailHero>

      <ReportMetadataPanel report={detail.report} caseHref={caseHref} />

      <ReportContextPanel
        report={detail.report}
        attachments={detail.attachments}
        context={context}
        openAttachmentPreview={actions.openAttachmentPreview}
        downloadReportAttachment={actions.downloadReportAttachment}
      />

      <ReportOperatorPathPanel hasLinkedCase={detail.report.internal_case_id != null} caseHref={caseHref} isMiniapp={context === "miniapp"} />

      <div className="flex flex-wrap gap-3">
        <Link href="/operazioni/segnalazioni" className="btn-secondary">
          Torna alla lista segnalazioni
        </Link>
        {context === "miniapp" ? (
          <Link href="/operazioni/miniapp/liste" className="btn-secondary">
            Liste personali
          </Link>
        ) : null}
      </div>
      <OperazioniAttachmentPreviewDialog
        open={detail.previewState != null}
        title={detail.previewState?.title ?? "Anteprima allegato"}
        url={detail.previewState?.url ?? null}
        mimeType={detail.previewState?.mimeType ?? null}
        textContent={detail.previewState?.textContent ?? null}
        onClose={actions.closePreview}
      />
    </div>
  );
}

export default function SegnalazioneDetailPage() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const context = searchParams.get("context");
  return (
    <OperazioniModulePage
      title="Dettaglio segnalazione"
      description="Contenuto, allegati e collegamento alla pratica."
      breadcrumb={`ID ${params.id}`}
    >
      {() => <SegnalazioneDetailContent reportId={params.id} context={context} />}
    </OperazioniModulePage>
  );
}
