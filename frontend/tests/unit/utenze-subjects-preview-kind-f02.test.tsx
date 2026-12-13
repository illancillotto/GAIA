import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { UtenzeSubjectsSection } from "@/components/utenze/utenze-subjects-section";
import type { UtenzeDocument, UtenzeSubjectDetail, UtenzeSubjectListItem } from "@/types/api";

// F02 (D-UT3): the subjects section picks the preview kind with the shared
// getDocumentPreviewKind, like the subject detail page: `.eml` is text and a
// missing extension falls back to the filename.

const api = vi.hoisted(() => ({
  getUtenzeSubjects: vi.fn(),
  getUtenzeSubject: vi.fn(),
  getUtenzeSubjectAuditLog: vi.fn(),
  downloadUtenzeDocumentBlob: vi.fn(),
  getUtenzeSubjectPaymentNotices: vi.fn(),
  listCapacitasInCassSyncJobs: vi.fn(),
  getAvvisiBySubject: vi.fn(),
}));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getUtenzeSubjects: api.getUtenzeSubjects,
  getUtenzeSubject: api.getUtenzeSubject,
  getUtenzeSubjectAuditLog: api.getUtenzeSubjectAuditLog,
  downloadUtenzeDocumentBlob: api.downloadUtenzeDocumentBlob,
  getUtenzeSubjectPaymentNotices: api.getUtenzeSubjectPaymentNotices,
  listCapacitasInCassSyncJobs: api.listCapacitasInCassSyncJobs,
}));
vi.mock("@/lib/ruolo-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ruolo-api")>()),
  getAvvisiBySubject: api.getAvvisiBySubject,
}));

const listItem: UtenzeSubjectListItem = {
  id: "subject-1",
  subject_type: "person",
  status: "active",
  source_system: "nas",
  source_external_id: null,
  source_name_raw: "Rossi_Mario_RSSMRA80A01H501U",
  display_name: "Rossi Mario",
  codice_fiscale: "RSSMRA80A01H501U",
  partita_iva: null,
  nas_folder_path: "/archive/R/Rossi_Mario",
  nas_folder_letter: "R",
  requires_review: false,
  imported_at: null,
  document_count: 1,
  created_at: "2026-10-01T08:00:00Z",
  updated_at: "2026-10-02T08:00:00Z",
};

function documentFixture(overrides: Partial<UtenzeDocument>): UtenzeDocument {
  return {
    id: "doc-1",
    filename: "report.pdf",
    relative_path: "report.pdf",
    nas_path: "/archive/R/Rossi_Mario/report.pdf",
    extension: ".pdf",
    is_pdf: true,
    doc_type: "visura",
    classification_source: "archive",
    smart_category: "cadastral",
    smart_category_label: "Visure",
    smart_priority: 60,
    smart_confidence: 0.85,
    smart_reason: null,
    content_classification_status: "not_started",
    content_category: null,
    content_category_label: null,
    content_confidence: null,
    content_reason: null,
    content_excerpt: null,
    content_classification_source: null,
    content_classified_at: null,
    content_classification_error: null,
    warnings: [],
    ...overrides,
  } as UtenzeDocument;
}

function subjectDetail(documents: UtenzeDocument[]): UtenzeSubjectDetail {
  return {
    id: "subject-1",
    subject_type: "person",
    status: "active",
    source_system: "nas",
    source_external_id: null,
    source_name_raw: "Rossi_Mario_RSSMRA80A01H501U",
    nas_folder_path: "/archive/R/Rossi_Mario",
    nas_folder_letter: "R",
    requires_review: false,
    imported_at: null,
    created_at: "2026-10-01T08:00:00Z",
    updated_at: "2026-10-02T08:00:00Z",
    person: {
      subject_id: "subject-1",
      cognome: "Rossi",
      nome: "Mario",
      codice_fiscale: "RSSMRA80A01H501U",
      anpr_id: null,
      stato_anpr: null,
      data_decesso: null,
      luogo_decesso_comune: null,
      last_anpr_check_at: null,
      last_c030_check_at: null,
      data_nascita: null,
      comune_nascita: "Oristano",
      indirizzo: null,
      comune_residenza: "Cabras",
      cap: null,
      email: null,
      telefono: null,
      note: null,
      created_at: "2026-10-01T08:00:00Z",
      updated_at: "2026-10-02T08:00:00Z",
    },
    company: null,
    documents,
    audit_log: [],
    catasto_documents: [],
  };
}

async function openPreview(document: UtenzeDocument): Promise<HTMLElement> {
  api.getUtenzeSubject.mockResolvedValue(subjectDetail([document]));
  render(<UtenzeSubjectsSection token="token" />);
  await waitFor(() => expect(screen.queryByText("Caricamento utenti in corso.")).not.toBeInTheDocument());
  fireEvent.click(screen.getByText("Rossi Mario"));
  const subjectDialog = await screen.findByRole("dialog", { name: "Vista rapida del registro" });
  fireEvent.click(await within(subjectDialog).findByRole("button", { name: new RegExp(document.filename.replace(".", "\\.")) }));
  const preview = await screen.findByRole("dialog", { name: "Anteprima documento" });
  await waitFor(() => expect(within(preview).queryByText("Caricamento anteprima...")).not.toBeInTheDocument());
  return preview;
}

function textPreviewOf(preview: HTMLElement): HTMLElement | null {
  return preview.querySelector("pre");
}

beforeEach(() => {
  vi.clearAllMocks();
  Object.defineProperty(URL, "createObjectURL", { configurable: true, writable: true, value: vi.fn(() => "blob:preview-1") });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, writable: true, value: vi.fn() });
  api.getUtenzeSubjects.mockResolvedValue({ items: [listItem], total: 1, page: 1, page_size: 20 });
  api.getUtenzeSubjectAuditLog.mockResolvedValue([]);
  api.getUtenzeSubjectPaymentNotices.mockResolvedValue([]);
  api.listCapacitasInCassSyncJobs.mockResolvedValue([]);
  api.getAvvisiBySubject.mockResolvedValue([]);
});

afterEach(() => {
  cleanup();
});

describe("UtenzeSubjectsSection preview kind aligned to getDocumentPreviewKind (F02)", () => {
  test.each([".eml", ".EML"])("previews %s mail files as text", async (extension) => {
    api.downloadUtenzeDocumentBlob.mockResolvedValue(new Blob(["From: ufficio@example.test\nOggetto: avviso"]));
    const preview = await openPreview(
      documentFixture({ filename: `messaggio${extension}`, extension, is_pdf: false }),
    );

    expect(textPreviewOf(preview)).toHaveTextContent("From: ufficio@example.test Oggetto: avviso");
    expect(within(preview).queryByText("Anteprima inline non disponibile per questo formato.")).not.toBeInTheDocument();
  });

  test("falls back to the filename extension when the document extension is missing", async () => {
    api.downloadUtenzeDocumentBlob.mockResolvedValue(new Blob(["contenuto nota"]));
    const preview = await openPreview(documentFixture({ filename: "nota.TXT", extension: null, is_pdf: false }));

    expect(textPreviewOf(preview)).toHaveTextContent("contenuto nota");
  });

  test("previews a .pdf extension as pdf even when is_pdf is false", async () => {
    api.downloadUtenzeDocumentBlob.mockResolvedValue(new Blob(["%PDF"]));
    const preview = await openPreview(documentFixture({ filename: "scansione.pdf", extension: ".pdf", is_pdf: false }));

    const frame = within(preview).getByTitle("scansione.pdf");
    expect(frame.tagName).toBe("IFRAME");
    expect(frame).toHaveAttribute("src", "blob:preview-1");
  });
});
