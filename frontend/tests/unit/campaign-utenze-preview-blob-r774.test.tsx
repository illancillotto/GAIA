import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import UtenzeSubjectDetailPage from "@/app/utenze/[id]/page";
import type { AnagraficaCatastoDocument, AnagraficaDocument, AnagraficaSubjectDetail } from "@/types/api";

const api = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn() },
  getStoredAccessToken: vi.fn(), getCurrentUser: vi.fn(), getMyPermissions: vi.fn(),
  getUtenzeSubject: vi.fn(), getUtenzeSubjectPaymentNotices: vi.fn(),
  getUtenzeSubjectNasImportStatus: vi.fn(), downloadUtenzeDocumentBlob: vi.fn(),
  downloadCatastoDocumentBlob: vi.fn(), createElaborazioneRichiesta: vi.fn(),
  convertToHtml: vi.fn(), read: vi.fn(), sheetToJson: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "subject-1" }), useRouter: () => api.router,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("@/lib/auth", () => ({ getStoredAccessToken: api.getStoredAccessToken, clearStoredAccessToken: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getCurrentUser: api.getCurrentUser, getMyPermissions: api.getMyPermissions,
  getUtenzeSubject: api.getUtenzeSubject, getUtenzeSubjectPaymentNotices: api.getUtenzeSubjectPaymentNotices,
  getUtenzeSubjectNasImportStatus: api.getUtenzeSubjectNasImportStatus,
  downloadUtenzeDocumentBlob: api.downloadUtenzeDocumentBlob,
  downloadCatastoDocumentBlob: api.downloadCatastoDocumentBlob,
  createElaborazioneRichiesta: api.createElaborazioneRichiesta,
}));
vi.mock("mammoth", () => ({ convertToHtml: api.convertToHtml }));
vi.mock("xlsx", () => ({ read: api.read, utils: { sheet_to_json: api.sheetToJson } }));
vi.mock("@/components/layout/app-shell", () => ({ AppShell: ({ children }: { children: ReactNode }) => <main>{children}</main> }));
vi.mock("@/components/layout/topbar", () => ({ Topbar: () => <header /> }));
vi.mock("@/components/anagrafica/AnprStatusCard", () => ({ AnprStatusCard: () => null }));
vi.mock("@/components/utenze/utenze-meter-readings-section", () => ({ UtenzeMeterReadingsSection: () => null }));
vi.mock("@/components/utenze/utenze-payment-notices-section", () => ({ UtenzePaymentNoticesSection: () => null }));
vi.mock("@/components/utenze/utenze-terreni-colture-section", () => ({ UtenzeTerreniColtureSection: () => null }));
vi.mock("@/components/utenze/utenze-domande-irrigue-section", () => ({ UtenzeDomandeIrrigueSection: () => null }));

function documentFixture(overrides: Partial<AnagraficaDocument> = {}): AnagraficaDocument {
  return {
    id: "doc-A", filename: "report.PDF", relative_path: "report.PDF", nas_path: "/archive/report.PDF",
    extension: ".PDF", is_pdf: true, doc_type: "visura", classification_source: "archive",
    smart_category: "cadastral", smart_category_label: "Visure e catasto", smart_priority: 60,
    smart_confidence: 0.85, smart_reason: null, content_classification_status: "not_started",
    content_category: null, content_category_label: null, content_confidence: null, content_reason: null,
    content_excerpt: null, content_classification_source: null, content_classified_at: null,
    content_classification_error: null, warnings: [], ...overrides,
  };
}
function catastoFixture(): AnagraficaCatastoDocument {
  return {
    id: "cat-A", request_id: null, comune: "ORISTANO", foglio: "1", particella: "2",
    subalterno: null, catasto: "Terreni", tipo_visura: "Sintetica", filename: "catasto.PDF",
    codice_fiscale: "RSSMRA80A01H501U", created_at: "2026-10-01T00:00:00Z",
  };
}
function subjectFixture(documents: AnagraficaDocument[], catasto: AnagraficaCatastoDocument[] = []): AnagraficaSubjectDetail {
  return {
    id: "subject-1", subject_type: "person", status: "active", source_system: "campaign-r774",
    source_external_id: null, source_name_raw: "Rossi Mario", nas_folder_path: null, nas_folder_letter: null,
    requires_review: false, imported_at: null, created_at: "2026-10-11T00:00:00Z", updated_at: "2026-10-11T00:00:00Z",
    person: {
      subject_id: "subject-1", cognome: "Rossi", nome: "Mario", codice_fiscale: "RSSMRA80A01H501U",
      anpr_id: null, stato_anpr: null, data_decesso: null, luogo_decesso_comune: null,
      last_anpr_check_at: null, last_c030_check_at: null, data_nascita: null, comune_nascita: null,
      indirizzo: null, comune_residenza: null, cap: null, email: null, telefono: null, note: null,
      created_at: "2026-10-11T00:00:00Z", updated_at: "2026-10-11T00:00:00Z",
    },
    company: null, documents, audit_log: [], catasto_documents: catasto,
  };
}

const originalCreate = Object.getOwnPropertyDescriptor(URL, "createObjectURL");
const originalRevoke = Object.getOwnPropertyDescriptor(URL, "revokeObjectURL");
const url = { create: vi.fn<(blob: Blob) => string>(), revoke: vi.fn<(value: string) => void>() };

async function ready(documents: AnagraficaDocument[], catasto: AnagraficaCatastoDocument[] = []) {
  api.getUtenzeSubject.mockResolvedValue(subjectFixture(documents, catasto));
  render(<UtenzeSubjectDetailPage />);
  await screen.findByText("Preview R774 ready");
  await act(async () => {});
}
function row(filename: string, section: string) {
  const article = screen.getByText(section).closest("article");
  if (!article) throw new Error("Missing document article");
  const control = within(article).getByText(filename).closest<HTMLElement>('[role="button"]');
  if (!control) throw new Error("Missing document row");
  return control;
}
async function openedDialog(filename: string, section: string) {
  fireEvent.click(within(row(filename, section)).getByRole("button", { name: "Preview" }));
  const dialog = await screen.findByRole("dialog", { name: "Anteprima documento" });
  await waitFor(() => expect(screen.queryByText("Caricamento anteprima...")).not.toBeInTheDocument());
  return dialog;
}

beforeEach(() => {
  vi.resetAllMocks();
  window.history.replaceState(null, "", "/utenze/subject-1");
  Object.defineProperty(URL, "createObjectURL", { configurable: true, writable: true, value: url.create });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, writable: true, value: url.revoke });
  url.create.mockReturnValue("blob:r774");
  api.getStoredAccessToken.mockReturnValue("campaign-token");
  api.getCurrentUser.mockResolvedValue({ enabled_modules: ["utenze"], role: "viewer" });
  api.getMyPermissions.mockResolvedValue({ granted_keys: [] });
  api.getUtenzeSubjectPaymentNotices.mockResolvedValue([]);
  api.getUtenzeSubjectNasImportStatus.mockResolvedValue({
    can_import_from_nas: false, missing_in_nas: true, matched_folder_path: null,
    matched_folder_name: null, total_files_in_nas: 0, pending_files_in_nas: 0, message: "Preview R774 ready",
  });
  api.downloadUtenzeDocumentBlob.mockResolvedValue(new Blob(["utenze text"]));
  api.downloadCatastoDocumentBlob.mockResolvedValue(new Blob(["catasto text"]));
  api.convertToHtml.mockResolvedValue({ value: "<p>R774 converted</p>", messages: [] });
  api.read.mockReturnValue({ SheetNames: ["Foglio R774"], Sheets: { "Foglio R774": {} } });
  api.sheetToJson.mockReturnValue([["cella R774"]]);
});
afterEach(() => {
  cleanup(); vi.restoreAllMocks();
  if (originalCreate) Object.defineProperty(URL, "createObjectURL", originalCreate);
  else Reflect.deleteProperty(URL, "createObjectURL");
  if (originalRevoke) Object.defineProperty(URL, "revokeObjectURL", originalRevoke);
  else Reflect.deleteProperty(URL, "revokeObjectURL");
});

// The preview dialog only reads the previewed document's filename: header, download name and body title.
describe("R774 preview dialog shows only the previewed filename", () => {
  test.each([
    ["Utenze document", "Documenti associati", "report.PDF"],
    ["Catasto document", "Correlazioni Catasto", "catasto.PDF"],
  ])("%s PDF exposes the filename in header, download link and frame", async (_label, section, filename) => {
    await ready([documentFixture()], [catastoFixture()]);
    const dialog = await openedDialog(filename, section);
    expect(document.getElementById("utenze-detail-document-preview-title")?.nextElementSibling).toHaveTextContent(filename);
    const link = within(dialog).getByRole("link", { name: "Scarica" });
    expect(link).toHaveAttribute("href", "blob:r774");
    expect(link).toHaveAttribute("download", filename);
    expect(within(dialog).getByTitle(filename).tagName).toBe("IFRAME");
    for (const hidden of ["anteprima documento tecnico", "Visure e catasto", "visura", "catasto", "archive", "0.85", "60"]) {
      expect(within(dialog).queryByText(hidden, { exact: true })).not.toBeInTheDocument();
    }
  });

  test.each([
    ["missing extension falls back to the filename", { filename: "note.TXT", extension: null, is_pdf: false }, "utenze text"],
    ["uppercase extension is normalized", { filename: "lettera", extension: ".DOCX", is_pdf: false }, "R774 converted"],
    ["spreadsheet extension opens the sheet preview", { filename: "tabella.xlsx", extension: ".xlsx", is_pdf: false }, "cella R774"],
  ])("Utenze document %s", async (_label, overrides, expectedText) => {
    await ready([documentFixture(overrides)]);
    const dialog = await openedDialog(overrides.filename, "Documenti associati");
    expect(await within(dialog).findByText(expectedText)).toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: "Scarica" })).toHaveAttribute("download", overrides.filename);
  });
});
