import { cn } from "@/lib/cn";
import { documentConfidenceLabel } from "@/lib/utenze-document-classification";
import type { AnagraficaDocument } from "@/types/api";

export function DocumentTypeOptions() {
  return (
    <>
      <option value="ingiunzione">Ingiunzione</option>
      <option value="notifica">Notifica</option>
      <option value="estratto_debito">Estratto debito</option>
      <option value="pratica_interna">Pratica interna</option>
      <option value="visura">Visura</option>
      <option value="corrispondenza">Corrispondenza</option>
      <option value="contratto">Contratto</option>
      <option value="altro">Altro</option>
    </>
  );
}

function DocumentContentNotes({ document }: { document: AnagraficaDocument }) {
  const notes = [
    { label: "Contenuto", text: document.content_reason },
    { label: "Estratto", text: document.content_excerpt, className: "mt-1 line-clamp-2" },
    { label: "Nota", text: document.content_classification_error, className: "mt-1 text-amber-700" },
  ].filter((note) => note.text);

  if (!notes.length) return null;
  return (
    <div className="mt-2 rounded-lg border border-gray-100 bg-gray-50 px-3 py-2 text-xs text-gray-600">
      {notes.map(({ label, text, className }) => (
        <p key={label} className={className}>{label}: {text}</p>
      ))}
    </div>
  );
}

type ActionProps = {
  children: string;
  className: string;
  disabled?: boolean;
  onClick: () => void;
};

function RowAction({ children, className, disabled, onClick }: ActionProps) {
  return (
    <button
      type="button"
      className={cn("text-sm font-medium", className)}
      disabled={disabled}
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
    >
      {children}
    </button>
  );
}

type RowProps = {
  document: AnagraficaDocument;
  isEditMode: boolean;
  isClassifying: boolean;
  onPreview: (document: AnagraficaDocument) => void;
  onTypeChange: (id: string, type: string) => void;
  onClassify: (id: string) => void;
  onRemove: (document: AnagraficaDocument) => void;
};

function DocumentClassificationBadges({ document }: { document: AnagraficaDocument }) {
  const { content_category_label, content_classification_status } = document;
  const statusLabel = content_classification_status === "not_started" ? "non analizzato" : content_classification_status;
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500">
      <span className="rounded-full bg-gray-100 px-2.5 py-1 font-medium text-gray-700">{document.classification_source}</span>
      <span className="rounded-full bg-gray-100 px-2.5 py-1 font-medium text-gray-700">
        confidenza {documentConfidenceLabel(document)}
      </span>
      <span className={cn(
        "rounded-full px-2.5 py-1 font-medium",
        content_category_label ? "bg-emerald-50 text-emerald-800" : "bg-gray-50 text-gray-500",
      )}>
        contenuto: {content_category_label || statusLabel}
      </span>
    </div>
  );
}

function DocumentActions({
  document, isEditMode, isClassifying, onPreview, onClassify, onRemove,
}: Omit<RowProps, "onTypeChange">) {
  const { id } = document;
  return (
    <div className="flex items-center justify-end gap-3">
      {id ? (
        <RowAction
          className="text-amber-700 transition hover:text-amber-800 disabled:cursor-wait disabled:opacity-60"
          disabled={isClassifying}
          onClick={() => onClassify(id)}
        >
          {isClassifying ? "Analisi..." : "Analizza contenuto"}
        </RowAction>
      ) : null}
      <RowAction className="text-[#1D4E35] transition hover:text-[#163a29]" onClick={() => onPreview(document)}>Preview</RowAction>
      {isEditMode && id ? (
        <RowAction className="text-red-600 transition hover:text-red-700" onClick={() => onRemove(document)}>Rimuovi</RowAction>
      ) : null}
    </div>
  );
}

export function DocumentRow({ onTypeChange, ...actions }: RowProps) {
  const { document, isEditMode, onPreview } = actions;
  const { id } = document;
  const openPreview = () => onPreview(document);

  return (
    <div
      className="cursor-pointer px-4 py-3 transition hover:bg-gray-50"
      onClick={openPreview}
      role="button"
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          openPreview();
        }
      }}
    >
      <div className="grid gap-3 md:grid-cols-[1.25fr_0.7fr_0.85fr_auto] md:items-center">
        <div>
          <p className="text-sm font-medium text-gray-900">{document.filename}</p>
          <p className="mt-1 break-all text-xs text-gray-500">{document.nas_path}</p>
          {document.smart_reason ? <p className="mt-1 text-xs text-gray-500">Formula: {document.smart_reason}</p> : null}
        </div>
        <select
          className={cn("form-control", !isEditMode && "bg-gray-50 text-gray-500")}
          value={document.doc_type}
          onClick={(event) => event.stopPropagation()}
          onChange={(event) => {
            if (id) onTypeChange(id, event.target.value);
          }}
          disabled={!isEditMode}
        >
          <DocumentTypeOptions />
        </select>
        <DocumentClassificationBadges document={document} />
        <DocumentActions {...actions} />
      </div>
      <DocumentContentNotes document={document} />
    </div>
  );
}
