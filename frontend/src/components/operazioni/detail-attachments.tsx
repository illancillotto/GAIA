import type { AttachmentPreviewState } from "@/components/operazioni/attachment-preview-actions";
import { OperazioniAttachmentPreviewDialog } from "@/components/operazioni/attachment-preview-dialog";
import { downloadAttachment } from "@/features/operazioni/api/client";

type OperazioniAttachmentListProps = {
  title: string;
  attachments: Record<string, unknown>[];
  openAttachmentPreview: (attachment: Record<string, unknown>) => Promise<void>;
  setError: (error: string | null) => void;
};

// Attachment cards with preview and download, shared by the pratica and attività detail pages.
export function OperazioniAttachmentList({ title, attachments, openAttachmentPreview, setError }: OperazioniAttachmentListProps) {
  return (
    <div className="mt-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#667267]">{title}</p>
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
                onClick={() =>
                  void openAttachmentPreview(attachment)
                }
              >
                Anteprima
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() =>
                  void downloadAttachment(
                    String(attachment.id),
                    String(attachment.original_filename ?? "attachment"),
                  ).catch((e) =>
                    setError(e instanceof Error ? e.message : "Errore download allegato"),
                  )
                }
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

type OperazioniAttachmentPreviewProps = {
  previewState: AttachmentPreviewState;
  closePreview: () => void;
};

// Attachment preview dialog bound to the detail page preview state (pratica, attività and segnalazione).
export function OperazioniAttachmentPreview({ previewState, closePreview }: OperazioniAttachmentPreviewProps) {
  return (
    <OperazioniAttachmentPreviewDialog
      open={previewState != null}
      title={previewState?.title ?? "Anteprima allegato"}
      url={previewState?.url ?? null}
      mimeType={previewState?.mimeType ?? null}
      textContent={previewState?.textContent ?? null}
      onClose={closePreview}
    />
  );
}
