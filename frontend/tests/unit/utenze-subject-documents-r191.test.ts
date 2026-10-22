import { describe, expect, test } from "vitest";

import { buildSubjectDocumentListView, SUBJECT_DOCUMENTS_COLLAPSED_LIMIT } from "@/lib/utenze-subject-documents";
import type { AnagraficaDocument } from "@/types/api";

function documentFixture(filename: string, overrides: Partial<AnagraficaDocument> = {}): AnagraficaDocument {
  return {
    id: `r191-${filename}`, filename, relative_path: filename, nas_path: `/archive/${filename}`,
    extension: ".pdf", is_pdf: true, doc_type: "altro", classification_source: "manual",
    smart_category: "other", smart_category_label: "Altro", smart_priority: 10,
    smart_confidence: 0, smart_reason: null, content_classification_status: "not_started",
    content_category: null, content_category_label: null, content_confidence: null,
    content_reason: null, content_excerpt: null, content_classification_source: null,
    content_classified_at: null, content_classification_error: null, warnings: [], ...overrides,
  };
}

const contract = { smart_category: "contract", smart_category_label: "Contratti", smart_priority: 50 };
const legal = { smart_category: "legal", smart_category_label: "Legale", smart_priority: 90 };

function names(documents: AnagraficaDocument[]): string[] {
  return documents.map((document) => document.filename);
}

describe("buildSubjectDocumentListView", () => {
  test("exports the collapsed limit used by the page copy", () => {
    expect(SUBJECT_DOCUMENTS_COLLAPSED_LIMIT).toBe(5);
  });

  test("an empty collection has no groups, no collapse and no active search", () => {
    expect(buildSubjectDocumentListView([], "", "all", false)).toEqual({
      textFilteredDocuments: [],
      documentCategoryOptions: [],
      filteredDocuments: [],
      hasActiveDocumentSearch: false,
      hiddenDocumentsCount: 0,
      shouldCollapseDocuments: false,
      documentGroups: [],
    });
  });

  test("without filters more than five documents collapse to the first five by priority then filename", () => {
    const documents = [
      documentFixture("o-2.pdf"), documentFixture("c-2.pdf", contract), documentFixture("o-1.pdf"),
      documentFixture("l-1.pdf", legal), documentFixture("c-1.pdf", contract), documentFixture("o-3.pdf"),
      documentFixture("o-4.pdf"),
    ];
    const view = buildSubjectDocumentListView(documents, "", "all", false);
    expect(view.textFilteredDocuments).toBe(view.filteredDocuments);
    expect(names(view.filteredDocuments)).toEqual(names(documents));
    expect(view.hasActiveDocumentSearch).toBe(false);
    expect(view.shouldCollapseDocuments).toBe(true);
    expect(view.hiddenDocumentsCount).toBe(2);
    expect(view.documentGroups.map((group) => [group.category, group.label, group.priority, names(group.items)])).toEqual([
      ["legal", "Legale", 90, ["l-1.pdf"]],
      ["contract", "Contratti", 50, ["c-1.pdf", "c-2.pdf"]],
      ["other", "Altro", 10, ["o-1.pdf", "o-2.pdf"]],
    ]);
    expect(view.documentCategoryOptions.map((group) => [group.category, names(group.items)])).toEqual([
      ["legal", ["l-1.pdf"]],
      ["contract", ["c-2.pdf", "c-1.pdf"]],
      ["other", ["o-2.pdf", "o-1.pdf", "o-3.pdf", "o-4.pdf"]],
    ]);

    const expanded = buildSubjectDocumentListView(documents, "", "all", true);
    expect(expanded.shouldCollapseDocuments).toBe(true);
    expect(expanded.hiddenDocumentsCount).toBe(2);
    expect(expanded.documentGroups.flatMap((group) => names(group.items))).toEqual([
      "l-1.pdf", "c-1.pdf", "c-2.pdf", "o-1.pdf", "o-2.pdf", "o-3.pdf", "o-4.pdf",
    ]);
  });

  test("equal-priority groups are ordered by label", () => {
    const documents = [
      documentFixture("z.pdf", { smart_category: "z", smart_category_label: "Zeta", smart_priority: 40 }),
      documentFixture("a.pdf", { smart_category: "a", smart_category_label: "Alpha", smart_priority: 40 }),
    ];
    expect(buildSubjectDocumentListView(documents, "", "all", false).documentGroups.map((group) => group.label)).toEqual(["Alpha", "Zeta"]);
  });

  test("search is trimmed, case-insensitive, ignores null fields and disables collapse", () => {
    const documents = [
      documentFixture("a.pdf", { content_excerpt: "Ingiunzione FISCALE" }),
      documentFixture("b.pdf", { smart_reason: "fiscale" }),
      documentFixture("c.pdf", { relative_path: "fiscale" }),
      ...["d", "e", "f", "g"].map((name) => documentFixture(`${name}.pdf`, { content_reason: "fiscale" })),
    ];
    const view = buildSubjectDocumentListView(documents, "  Fiscale ", "all", false);
    expect(names(view.textFilteredDocuments)).toEqual(["a.pdf", "b.pdf", "d.pdf", "e.pdf", "f.pdf", "g.pdf"]);
    expect(view.hasActiveDocumentSearch).toBe(true);
    expect(view.shouldCollapseDocuments).toBe(false);
    expect(view.hiddenDocumentsCount).toBe(1);
    expect(view.documentGroups.flatMap((group) => names(group.items))).toHaveLength(6);
  });

  test("whitespace-only search is not active", () => {
    const view = buildSubjectDocumentListView([documentFixture("a.pdf")], "   ", "all", false);
    expect(view.hasActiveDocumentSearch).toBe(false);
    expect(names(view.textFilteredDocuments)).toEqual(["a.pdf"]);
  });

  test("a category filter narrows filtered documents but not the category options", () => {
    const documents = [documentFixture("o.pdf"), documentFixture("c.pdf", contract), documentFixture("l.pdf", legal)];
    const view = buildSubjectDocumentListView(documents, "", "contract", false);
    expect(names(view.filteredDocuments)).toEqual(["c.pdf"]);
    expect(names(view.textFilteredDocuments)).toEqual(["o.pdf", "c.pdf", "l.pdf"]);
    expect(view.documentCategoryOptions.map((group) => group.category)).toEqual(["legal", "contract", "other"]);
    expect(view.hasActiveDocumentSearch).toBe(true);
    expect(view.documentGroups.map((group) => group.category)).toEqual(["contract"]);
  });
});
