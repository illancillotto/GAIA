import { formatRiordinoDate, formatRiordinoFileSize, formatRiordinoLabel } from "@/components/riordino/shared/format";
import type { RiordinoDocument } from "@/types/riordino";

type RiordinoDocumentListItemProps = {
  document: RiordinoDocument;
  busy: boolean;
  onDownload: () => void;
  onDelete: () => void;
};

export function RiordinoDocumentListItem({ document, busy, onDownload, onDelete }: RiordinoDocumentListItemProps) {
  return (
    <div className="rounded-2xl border border-gray-100 px-4 py-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-semibold text-gray-900">{document.original_filename}</p>
        {document.deleted_at ? <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs text-red-700">eliminato</span> : null}
      </div>
      <p className="mt-1 text-sm text-gray-600">
        {formatRiordinoLabel(document.document_type)} • {formatRiordinoFileSize(document.file_size_bytes)} • {formatRiordinoDate(document.uploaded_at, true)}
      </p>
      {document.notes ? <p className="mt-2 text-sm text-gray-600">{document.notes}</p> : null}
      {!document.deleted_at ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <button className="btn-secondary" disabled={busy} onClick={onDownload} type="button">
            Scarica
          </button>
          <button className="btn-secondary" disabled={busy} onClick={onDelete} type="button">
            Soft delete
          </button>
        </div>
      ) : null}
    </div>
  );
}
