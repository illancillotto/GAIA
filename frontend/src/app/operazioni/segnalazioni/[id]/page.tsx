"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";

import { OperazioniAttachmentPreviewDialog } from "@/components/operazioni/attachment-preview-dialog";
import {
  OperazioniBreadcrumb,
  OperazioniCollectionPanel,
  OperazioniDetailHero,
  OperazioniHeroNotice,
  OperazioniInfoGrid,
} from "@/components/operazioni/collection-layout";
import { OperazioniModulePage } from "@/components/operazioni/operazioni-module-page";
import { downloadAttachment, getAttachmentPreviewData, getReport, getReportAttachments } from "@/features/operazioni/api/client";
import { errorMessageOr } from "@/lib/presentation";

import { ReportAttachmentList, ReportOperatorPathPanel } from "./report-detail-sections";

type PreviewState = { title: string; url: string | null; mimeType: string; textContent?: string | null };

function miniappContextQuery(context: string | null): string {
  return context === "miniapp" ? "?context=miniapp" : "";
}

// Detail text: only null/undefined fall back, so 0 and "" are printed as they are.
function textOr(value: unknown, fallback: string): string {
  return value != null ? String(value) : fallback;
}

// Operator, team and vehicle references: every falsy id (0 and "" included) shows "—".
function idText(value: unknown): string {
  return value ? `ID ${String(value)}` : "—";
}

// Report timestamps in it-IT local format: every falsy value ("" included) shows "—".
function dateTimeText(value: unknown): string {
  return value ? new Date(value as string).toLocaleString("it-IT") : "—";
}

function revokePreviewUrl(previewState: PreviewState | null) {
  if (previewState?.url) {
    URL.revokeObjectURL(previewState.url);
  }
}

function SegnalazioneDetailContent({ reportId, context }: { reportId: string; context: string | null }) {
  const [report, setReport] = useState<Record<string, unknown> | null>(null);
  const [attachments, setAttachments] = useState<Record<string, unknown>[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [previewState, setPreviewState] = useState<PreviewState | null>(null);

  const loadReport = useCallback(async () => {
    try {
      const data = await getReport(reportId);
      const attachmentsData = await getReportAttachments(reportId).catch(() => []);
      setReport(data);
      setAttachments(Array.isArray(attachmentsData) ? attachmentsData : []);
      setError(null);
    } catch (e) {
      setError(errorMessageOr(e, "Errore caricamento segnalazione"));
    } finally {
      setLoading(false);
    }
  }, [reportId]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  useEffect(() => {
    return () => {
      revokePreviewUrl(previewState);
    };
  }, [previewState]);

  async function openAttachmentPreview(attachment: Record<string, unknown>) {
    try {
      revokePreviewUrl(previewState);
      const data = await getAttachmentPreviewData(String(attachment.id));
      const url = data.textContent != null ? null : URL.createObjectURL(data.blob);
      setPreviewState({
        title: String(attachment.original_filename ?? data.filename ?? "Allegato"),
        url,
        mimeType: data.mimeType,
        textContent: data.textContent ?? null,
      });
    } catch (e) {
      setError(errorMessageOr(e, "Errore anteprima allegato"));
    }
  }

  function downloadReportAttachment(attachment: Record<string, unknown>) {
    void downloadAttachment(
      String(attachment.id),
      textOr(attachment.original_filename, "attachment"),
    ).catch((e) =>
      setError(errorMessageOr(e, "Errore download allegato")),
    );
  }

  function closePreview() {
    revokePreviewUrl(previewState);
    setPreviewState(null);
  }

  if (loading) {
    return <p className="text-sm text-gray-500">Caricamento segnalazione in corso...</p>;
  }

  if (error || !report) {
    return (
      <article className="panel-card">
        <p className="text-sm font-medium text-red-700">{error || "Segnalazione non trovata"}</p>
      </article>
    );
  }

  const caseHref = `/operazioni/pratiche/${report.internal_case_id as string}${miniappContextQuery(context)}`;

  return (
    <div className="page-stack">
      <OperazioniBreadcrumb
        items={[
          { label: "Operazioni", href: "/operazioni" },
          { label: "Segnalazioni", href: "/operazioni/segnalazioni" },
          { label: textOr(report.report_number, "Dettaglio") },
        ]}
      />

      <OperazioniDetailHero
        eyebrow="Field report"
        title={textOr(report.title, "Segnalazione")}
        description="Scheda di lettura rapida per numero segnalazione, stato corrente e collegamento alla pratica interna."
        status={textOr(report.status, "submitted")}
        statusTone="bg-amber-50 text-amber-700"
      >
        {report.internal_case_id != null ? (
          <OperazioniHeroNotice
            title="Pratica collegata"
            description={`La segnalazione e gia agganciata alla pratica ${String(report.internal_case_id)}.`}
          />
        ) : (
          <OperazioniHeroNotice
            title="Da collegare"
            description="Questa segnalazione non risulta ancora agganciata a una pratica interna."
          />
        )}
      </OperazioniDetailHero>

      <OperazioniCollectionPanel
        title="Metadati segnalazione"
        description="Riferimenti base per numero, data apertura e allineamento con la pratica interna."
        count={6}
      >
        <OperazioniInfoGrid
          items={[
            { label: "Numero", value: textOr(report.report_number, "—") },
            {
              label: "Data creazione",
              value: dateTimeText(report.created_at),
            },
            {
              label: "Pratica",
              value:
                report.internal_case_id != null ? (
                  <Link href={caseHref} className="text-[#1D4E35] hover:underline">
                    Apri pratica collegata
                  </Link>
                ) : (
                  "Non collegata"
                ),
            },
            { label: "Operatore", value: idText(report.reporter_user_id) },
            { label: "Team", value: idText(report.team_id) },
            { label: "Mezzo", value: idText(report.vehicle_id) },
          ]}
        />
        {report.description ? (
          <div className="mt-4 rounded-2xl border border-[#e6ebe5] bg-[#fbfcfa] p-4 text-sm text-gray-700">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#667267]">Descrizione</p>
            <p className="mt-2 leading-6">{String(report.description)}</p>
          </div>
        ) : null}
      </OperazioniCollectionPanel>

      <OperazioniCollectionPanel
        title="Contesto operativo"
        description="Coordinate, attività correlata e metadati di ricezione disponibili sulla segnalazione."
        count={5 + attachments.length}
      >
        <OperazioniInfoGrid
          items={[
            {
              label: "Attività collegata",
              value: report.operator_activity_id ? (
                <Link href={`/operazioni/attivita/${String(report.operator_activity_id)}${miniappContextQuery(context)}`} className="text-[#1D4E35] hover:underline">
                  Apri attività collegata
                </Link>
              ) : "Non collegata",
            },
            {
              label: "Latitudine",
              value: textOr(report.latitude, "—"),
            },
            {
              label: "Longitudine",
              value: textOr(report.longitude, "—"),
            },
            {
              label: "Accuratezza GPS",
              value: report.gps_accuracy_meters != null ? `${String(report.gps_accuracy_meters)} m` : "—",
            },
            {
              label: "Ricezione server",
              value: dateTimeText(report.server_received_at),
            },
          ]}
        />
        {attachments.length > 0 ? (
          <ReportAttachmentList attachments={attachments} onPreview={openAttachmentPreview} onDownload={downloadReportAttachment} />
        ) : null}
      </OperazioniCollectionPanel>

      <ReportOperatorPathPanel hasLinkedCase={report.internal_case_id != null} caseHref={caseHref} isMiniapp={context === "miniapp"} />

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
        open={previewState != null}
        title={previewState?.title ?? "Anteprima allegato"}
        url={previewState?.url ?? null}
        mimeType={previewState?.mimeType ?? null}
        textContent={previewState?.textContent ?? null}
        onClose={closePreview}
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
