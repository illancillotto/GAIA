import type { AnagraficaDocument } from "@/types/api";

// Read-only parts of a document row in the Utenze subject detail "Documenti associati"
// list. Each part depends only on the document; selects and actions stay in the page.

function documentConfidenceLabel(document: AnagraficaDocument): string {
  const confidence = document.smart_confidence;
  if (confidence >= 0.85) return "alta";
  if (confidence >= 0.6) return "media";
  return "bassa";
}

export function DocumentFileSummary({ document }: { document: AnagraficaDocument }) {
  return (
    <div>
      <p className="text-sm font-medium text-gray-900">{document.filename}</p>
      <p className="mt-1 break-all text-xs text-gray-500">{document.nas_path}</p>
      {document.smart_reason ? (
        <p className="mt-1 text-xs text-gray-500">Formula: {document.smart_reason}</p>
      ) : null}
    </div>
  );
}

export function DocumentClassificationBadges({ document }: { document: AnagraficaDocument }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500">
      <span className="rounded-full bg-gray-100 px-2.5 py-1 font-medium text-gray-700">{document.classification_source}</span>
      <span className="rounded-full bg-gray-100 px-2.5 py-1 font-medium text-gray-700">
        confidenza {documentConfidenceLabel(document)}
      </span>
      {document.content_category_label ? (
        <span className="rounded-full bg-emerald-50 px-2.5 py-1 font-medium text-emerald-800">
          contenuto: {document.content_category_label}
        </span>
      ) : (
        <span className="rounded-full bg-gray-50 px-2.5 py-1 font-medium text-gray-500">
          contenuto: {document.content_classification_status === "not_started" ? "non analizzato" : document.content_classification_status}
        </span>
      )}
    </div>
  );
}

export function DocumentContentNotes({ document }: { document: AnagraficaDocument }) {
  return document.content_reason || document.content_excerpt || document.content_classification_error ? (
    <div className="mt-2 rounded-lg border border-gray-100 bg-gray-50 px-3 py-2 text-xs text-gray-600">
      {document.content_reason ? <p>Contenuto: {document.content_reason}</p> : null}
      {document.content_excerpt ? <p className="mt-1 line-clamp-2">Estratto: {document.content_excerpt}</p> : null}
      {document.content_classification_error ? (
        <p className="mt-1 text-amber-700">Nota: {document.content_classification_error}</p>
      ) : null}
    </div>
  ) : null;
}
