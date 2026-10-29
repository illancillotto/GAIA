import Link from "next/link";

import { OperazioniCollectionPanel } from "@/components/operazioni/collection-layout";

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
