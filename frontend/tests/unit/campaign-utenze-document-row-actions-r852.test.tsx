import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import UtenzeSubjectDetailPage from "@/app/utenze/[id]/page";
import type { AnagraficaDocument, AnagraficaSubjectDetail, AnagraficaSubjectNasImportStatus, CurrentUser } from "@/types/api";

const api = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn() },
  getStoredAccessToken: vi.fn(),
  clearStoredAccessToken: vi.fn(),
  getCurrentUser: vi.fn(),
  getMyPermissions: vi.fn(),
  getUtenzeSubject: vi.fn(),
  getUtenzeSubjectPaymentNotices: vi.fn(),
  getUtenzeSubjectNasImportStatus: vi.fn(),
  classifyUtenzeDocumentContent: vi.fn(),
  downloadUtenzeDocumentBlob: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "subject-r852" }),
  useRouter: () => api.router,
  useSearchParams: () => new URLSearchParams(window.location.search),
  usePathname: () => window.location.pathname,
}));
vi.mock("@/lib/auth", () => ({
  getStoredAccessToken: api.getStoredAccessToken,
  clearStoredAccessToken: api.clearStoredAccessToken,
}));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getCurrentUser: api.getCurrentUser,
  getMyPermissions: api.getMyPermissions,
  getUtenzeSubject: api.getUtenzeSubject,
  getUtenzeSubjectPaymentNotices: api.getUtenzeSubjectPaymentNotices,
  getUtenzeSubjectNasImportStatus: api.getUtenzeSubjectNasImportStatus,
  classifyUtenzeDocumentContent: api.classifyUtenzeDocumentContent,
  downloadUtenzeDocumentBlob: api.downloadUtenzeDocumentBlob,
}));

const token = "r852-token";
const timestamp = "2026-10-26T08:00:00Z";
const nasMessage = "R852 NAS pronto";
const classifyClassName =
  "text-sm font-medium text-amber-700 transition hover:text-amber-800 disabled:cursor-wait disabled:opacity-60";
const previewClassName = "text-sm font-medium text-[#1D4E35] transition hover:text-[#163a29]";
const removeClassName = "text-sm font-medium text-red-600 transition hover:text-red-700";

function userFixture(): CurrentUser {
  return {
    id: 852, username: "r852", email: "r852@example.invalid", role: "viewer", is_active: true,
    module_accessi: false, module_rete: false, module_inventario: false, module_catasto: false,
    module_utenze: true, module_operazioni: false, module_riordino: false,
    module_ruolo: false, module_presenze: false, enabled_modules: ["utenze"],
  };
}

function documentFixture(overrides: Partial<AnagraficaDocument> = {}): AnagraficaDocument {
  return {
    id: "document-r852", filename: "with-id.pdf", relative_path: "with-id.pdf",
    nas_path: "/archive/R/with-id.pdf", extension: ".pdf", is_pdf: true,
    doc_type: "altro", classification_source: "manual", smart_category: "other",
    smart_category_label: "Altro", smart_priority: 10, smart_confidence: 0.2, smart_reason: null,
    content_classification_status: "not_started", content_category: null,
    content_category_label: null, content_confidence: null, content_reason: null,
    content_excerpt: null, content_classification_source: null, content_classified_at: null,
    content_classification_error: null, warnings: [], ...overrides,
  };
}

function subjectFixture(): AnagraficaSubjectDetail {
  return {
    id: "subject-r852", subject_type: "company", status: "active", source_system: "campaign-r852",
    source_external_id: null, source_name_raw: "Azienda R852", nas_folder_path: null,
    nas_folder_letter: null, requires_review: false, imported_at: null,
    created_at: timestamp, updated_at: timestamp, person: null,
    company: {
      subject_id: "subject-r852", ragione_sociale: "Azienda R852", partita_iva: "12345678901",
      codice_fiscale: null, forma_giuridica: null, sede_legale: null, comune_sede: null,
      cap: null, email_pec: null, telefono: null, note: null, created_at: timestamp, updated_at: timestamp,
    },
    documents: [
      documentFixture(),
      documentFixture({ id: "", filename: "without-id.pdf", relative_path: "without-id.pdf", nas_path: "/archive/R/without-id.pdf" }),
    ],
    catasto_documents: [],
    audit_log: [],
  };
}

function nasStatus(): AnagraficaSubjectNasImportStatus {
  return {
    can_import_from_nas: false, missing_in_nas: true, matched_folder_path: null,
    matched_folder_name: null, total_files_in_nas: 0, pending_files_in_nas: 0, message: nasMessage,
  };
}

async function ready() {
  api.getUtenzeSubject.mockResolvedValue(subjectFixture());
  render(<UtenzeSubjectDetailPage />);
  await screen.findByText(nasMessage);
  await act(async () => {});
}

function enableEditing() {
  fireEvent.click(screen.getByRole("button", { name: "Modifica" }));
  fireEvent.click(screen.getByRole("button", { name: "Abilita modifica" }));
  expect(screen.getByText("Modalità modifica attiva")).toBeInTheDocument();
}

function actionCell(filename: string): HTMLElement {
  const row = screen.getByText(filename).closest<HTMLElement>('[role="button"]');
  if (!row) throw new Error(`Missing document row for ${filename}`);
  return row.children[0].children[3] as HTMLElement;
}

function actionButtons(filename: string): Array<[string | null, string, boolean]> {
  return Array.from(actionCell(filename).children).map((child) => [
    child.textContent,
    child.className,
    (child as HTMLButtonElement).disabled,
  ]);
}

beforeEach(() => {
  vi.resetAllMocks();
  window.history.replaceState(null, "", "/utenze/subject-r852?embedded=1");
  api.getStoredAccessToken.mockReturnValue(token);
  api.getCurrentUser.mockResolvedValue(userFixture());
  api.getMyPermissions.mockResolvedValue({ sections: [], granted_keys: [] });
  api.getUtenzeSubjectPaymentNotices.mockResolvedValue([]);
  api.getUtenzeSubjectNasImportStatus.mockResolvedValue(nasStatus());
  api.downloadUtenzeDocumentBlob.mockReturnValue(new Promise(() => {}));
  api.classifyUtenzeDocumentContent.mockReturnValue(new Promise(() => {}));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("R852 associated document row: action cell", () => {
  test("read-only mode renders classify and preview only for documents with an id", async () => {
    await ready();

    expect(actionCell("with-id.pdf").tagName).toBe("DIV");
    expect(actionCell("with-id.pdf").className).toBe("flex items-center justify-end gap-3");
    expect(actionButtons("with-id.pdf")).toEqual([
      ["Analizza contenuto", classifyClassName, false],
      ["Preview", previewClassName, false],
    ]);
    expect(actionButtons("without-id.pdf")).toEqual([["Preview", previewClassName, false]]);
    for (const button of within(actionCell("with-id.pdf")).getAllByRole("button")) {
      expect(button).toHaveAttribute("type", "button");
    }
  });

  test("edit mode appends the remove action only for documents with an id", async () => {
    await ready();
    enableEditing();

    expect(actionButtons("with-id.pdf")).toEqual([
      ["Analizza contenuto", classifyClassName, false],
      ["Preview", previewClassName, false],
      ["Rimuovi", removeClassName, false],
    ]);
    expect(actionButtons("without-id.pdf")).toEqual([["Preview", previewClassName, false]]);
  });

  test("classify does not bubble to the row preview and marks only its own row busy", async () => {
    await ready();

    fireEvent.click(within(actionCell("with-id.pdf")).getByRole("button", { name: "Analizza contenuto" }));

    expect(api.classifyUtenzeDocumentContent).toHaveBeenCalledExactlyOnceWith(token, "document-r852");
    expect(api.downloadUtenzeDocumentBlob).not.toHaveBeenCalled();
    expect(actionButtons("with-id.pdf")).toEqual([
      ["Analisi...", classifyClassName, true],
      ["Preview", previewClassName, false],
    ]);
  });

  test("preview button opens the preview once without bubbling to the row", async () => {
    await ready();

    fireEvent.click(within(actionCell("with-id.pdf")).getByRole("button", { name: "Preview" }));

    expect(api.downloadUtenzeDocumentBlob).toHaveBeenCalledExactlyOnceWith(token, "document-r852");
  });

  test("preview of a document without id reports the missing identifier", async () => {
    await ready();

    fireEvent.click(within(actionCell("without-id.pdf")).getByRole("button", { name: "Preview" }));

    expect(screen.getByText("Il documento non ha un identificativo valido per la preview.")).toBeInTheDocument();
    expect(api.downloadUtenzeDocumentBlob).not.toHaveBeenCalled();
  });

  test("remove opens the deletion panel without bubbling to the row preview", async () => {
    await ready();
    enableEditing();

    fireEvent.click(within(actionCell("with-id.pdf")).getByRole("button", { name: "Rimuovi" }));

    expect(screen.getByText("Cancellazione documento")).toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toHaveValue("");
    expect(api.downloadUtenzeDocumentBlob).not.toHaveBeenCalled();
  });
});
