import Link from "next/link";

import { OperazioniCollectionPanel, OperazioniInfoGrid } from "@/components/operazioni/collection-layout";

import { dateTimeText, idText, miniappContextQuery, textOr } from "./report-detail-format";

type ReportAttachmentListProps = {
  attachments: Record<string, unknown>[];
  onPreview: (attachment: Record<string, unknown>) => void;
  onDownload: (attachment: Record<string, unknown>) => void;
};

// "Allegati" block of the operational context panel: one card per attachment with preview and download.
export function ReportAttachmentList({ attachments, onPreview, onDownload }: ReportAttachmentListProps) {
  return (
    <div className="mt-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#667267]">Allegati</p>
      <div className="mt-3 space-y-3">
        {attachments.map((attachment) => (
          <div key={String(attachment.id)} className="rounded-[24px] border border-[#e6ebe5] bg-[linear-gradient(180deg,_#ffffff,_#fbfcfa)] px-4 py-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-gray-900">{String(attachment.original_filename ?? "Allegato")}</p>
                <p className="mt-1 truncate text-xs leading-5 text-gray-500">
                  {String(attachment.mime_type ?? "tipo sconosciuto")}
                  {attachment.file_size_bytes != null ? ` · ${String(attachment.file_size_bytes)} bytes` : ""}
                </p>
              </div>
              <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-semibold text-gray-600">
                {String(attachment.attachment_type ?? "file")}
              </span>
            </div>
            <div className="mt-4 flex flex-wrap gap-3">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => onPreview(attachment)}
              >
                Anteprima
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => onDownload(attachment)}
              >
                Scarica
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

type ReportOperatorPathPanelProps = {
  hasLinkedCase: boolean;
  caseHref: string;
  isMiniapp: boolean;
};

// "Percorso operatore" panel: the count matches the links shown (linked case, mini-app lists, mini-app).
export function ReportOperatorPathPanel({ hasLinkedCase, caseHref, isMiniapp }: ReportOperatorPathPanelProps) {
  return (
    <OperazioniCollectionPanel
      title="Percorso operatore"
      description="Navigazione rapida per rientrare nella mini-app o continuare sulla pratica generata."
      count={1 + (hasLinkedCase ? 1 : 0) + (isMiniapp ? 1 : 0)}
    >
      <div className="flex flex-wrap gap-3">
        {hasLinkedCase ? (
          <Link href={caseHref} className="btn-primary">
            Apri pratica collegata
          </Link>
        ) : null}
        {isMiniapp ? (
          <Link href="/operazioni/miniapp/liste" className="btn-secondary">
            Torna a liste personali
          </Link>
        ) : null}
        <Link href="/operazioni/miniapp" className="btn-secondary">
          Apri mini-app
        </Link>
      </div>
    </OperazioniCollectionPanel>
  );
}

type ReportMetadataPanelProps = {
  report: Record<string, unknown>;
  caseHref: string;
};

// "Metadati segnalazione" panel: number, creation date, linked case, operator, team, vehicle and description.
export function ReportMetadataPanel({ report, caseHref }: ReportMetadataPanelProps) {
  return (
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
  );
}

type ReportContextPanelProps = {
  report: Record<string, unknown>;
  attachments: Record<string, unknown>[];
  context: string | null;
  openAttachmentPreview: (attachment: Record<string, unknown>) => void;
  downloadReportAttachment: (attachment: Record<string, unknown>) => void;
};

// "Contesto operativo" panel: linked activity, coordinates, GPS accuracy, server receipt and attachments.
export function ReportContextPanel({
  report,
  attachments,
  context,
  openAttachmentPreview,
  downloadReportAttachment,
}: ReportContextPanelProps) {
  return (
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
  );
}
