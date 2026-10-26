import type { AnagraficaDocument } from "@/types/api";

// Action cell of a document row in the Utenze subject detail "Documenti associati" list.
// Every action stops propagation so the click does not also trigger the row preview.

type DocumentRowActionsProps = {
  document: AnagraficaDocument;
  isEditMode: boolean;
  classifyingContentDocumentId: string | null;
  onClassifyContent: (documentId: string) => void;
  onPreview: () => void;
  onRemove: () => void;
};

export function DocumentRowActions({
  document,
  isEditMode,
  classifyingContentDocumentId,
  onClassifyContent,
  onPreview,
  onRemove,
}: DocumentRowActionsProps) {
  return (
    <div className="flex items-center justify-end gap-3">
      {document.id ? (
        <button
          className="text-sm font-medium text-amber-700 transition hover:text-amber-800 disabled:cursor-wait disabled:opacity-60"
          type="button"
          disabled={classifyingContentDocumentId === document.id}
          onClick={(event) => {
            event.stopPropagation();
            onClassifyContent(document.id as string);
          }}
        >
          {classifyingContentDocumentId === document.id ? "Analisi..." : "Analizza contenuto"}
        </button>
      ) : null}
      <button
        className="text-sm font-medium text-[#1D4E35] transition hover:text-[#163a29]"
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          onPreview();
        }}
      >
        Preview
      </button>
      {isEditMode && document.id ? (
        <button
          className="text-sm font-medium text-red-600 transition hover:text-red-700"
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onRemove();
          }}
        >
          Rimuovi
        </button>
      ) : null}
    </div>
  );
}
