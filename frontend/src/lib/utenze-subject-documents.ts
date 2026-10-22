import type { AnagraficaDocument } from "@/types/api";

// Reading view of the documents associated with a subject: text search,
// smart-category filter, priority ordering, default collapse and grouping by
// smart category. Pure derivation of the subject detail page state.

export const SUBJECT_DOCUMENTS_COLLAPSED_LIMIT = 5;

export type DocumentSmartGroup = {
  category: string;
  label: string;
  priority: number;
  items: AnagraficaDocument[];
};

export type SubjectDocumentListView = {
  textFilteredDocuments: AnagraficaDocument[];
  documentCategoryOptions: DocumentSmartGroup[];
  filteredDocuments: AnagraficaDocument[];
  hasActiveDocumentSearch: boolean;
  hiddenDocumentsCount: number;
  shouldCollapseDocuments: boolean;
  documentGroups: DocumentSmartGroup[];
};

function getDocumentSmartPriority(document: AnagraficaDocument): number {
  return document.smart_priority;
}

function getDocumentSmartLabel(document: AnagraficaDocument): string {
  return document.smart_category_label;
}

function getDocumentSmartCategory(document: AnagraficaDocument): string {
  return document.smart_category;
}

function groupDocumentsForReading(documents: AnagraficaDocument[]): DocumentSmartGroup[] {
  const groups = new Map<string, DocumentSmartGroup>();
  for (const document of documents) {
    const category = getDocumentSmartCategory(document);
    const existing = groups.get(category);
    if (existing) {
      existing.items.push(document);
      continue;
    }
    groups.set(category, {
      category,
      label: getDocumentSmartLabel(document),
      priority: getDocumentSmartPriority(document),
      items: [document],
    });
  }
  return Array.from(groups.values()).sort((left, right) => right.priority - left.priority || left.label.localeCompare(right.label));
}

function matchesDocumentSearch(document: AnagraficaDocument, normalizedDocumentSearch: string): boolean {
  if (!normalizedDocumentSearch) {
    return true;
  }
  const searchableFields = [
    document.filename,
    document.nas_path,
    document.doc_type,
    document.classification_source,
    document.smart_category,
    document.smart_category_label,
    document.smart_reason,
    document.content_category,
    document.content_category_label,
    document.content_reason,
    document.content_excerpt,
    document.content_classification_source,
  ];
  return searchableFields.some((field) => (field ?? "").toLowerCase().includes(normalizedDocumentSearch));
}

export function buildSubjectDocumentListView(
  documents: AnagraficaDocument[],
  documentSearch: string,
  documentCategoryFilter: string,
  isDocumentsExpanded: boolean,
): SubjectDocumentListView {
  const normalizedDocumentSearch = documentSearch.trim().toLowerCase();
  const textFilteredDocuments = documents.filter((document) => matchesDocumentSearch(document, normalizedDocumentSearch));
  const documentCategoryOptions = groupDocumentsForReading(textFilteredDocuments);
  const filteredDocuments =
    documentCategoryFilter === "all"
      ? textFilteredDocuments
      : textFilteredDocuments.filter((document) => getDocumentSmartCategory(document) === documentCategoryFilter);
  const sortedDocuments = [...filteredDocuments].sort((left, right) => {
    const priorityDelta = getDocumentSmartPriority(right) - getDocumentSmartPriority(left);
    if (priorityDelta !== 0) return priorityDelta;
    return left.filename.localeCompare(right.filename);
  });
  const hasActiveDocumentSearch = normalizedDocumentSearch.length > 0 || documentCategoryFilter !== "all";
  const hiddenDocumentsCount = Math.max(sortedDocuments.length - SUBJECT_DOCUMENTS_COLLAPSED_LIMIT, 0);
  const shouldCollapseDocuments = !hasActiveDocumentSearch && sortedDocuments.length > SUBJECT_DOCUMENTS_COLLAPSED_LIMIT;
  const visibleDocuments =
    shouldCollapseDocuments && !isDocumentsExpanded
      ? sortedDocuments.slice(0, SUBJECT_DOCUMENTS_COLLAPSED_LIMIT)
      : sortedDocuments;
  return {
    textFilteredDocuments,
    documentCategoryOptions,
    filteredDocuments,
    hasActiveDocumentSearch,
    hiddenDocumentsCount,
    shouldCollapseDocuments,
    documentGroups: groupDocumentsForReading(visibleDocuments),
  };
}
