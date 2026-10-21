import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import UtenzeSubjectDetailPage from "@/app/utenze/[id]/page";
import type { AnagraficaCatastoDocument, AnagraficaDocument, AnagraficaSubjectDetail } from "@/types/api";

// F02 (D-UT3): the document preview overlay of the subject detail page follows the
// R139 pattern of UtenzeSubjectsSection: labelled modal dialog, focus moved to the
// close button on open and returned to the opener on close (button or Escape).

const api = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn() },
  getStoredAccessToken: vi.fn(), getCurrentUser: vi.fn(), getMyPermissions: vi.fn(),
  getUtenzeSubject: vi.fn(), getUtenzeSubjectPaymentNotices: vi.fn(),
  getUtenzeSubjectNasImportStatus: vi.fn(), downloadUtenzeDocumentBlob: vi.fn(),
  downloadCatastoDocumentBlob: vi.fn(),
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
}));
vi.mock("@/components/layout/app-shell", () => ({ AppShell: ({ children }: { children: ReactNode }) => <main>{children}</main> }));
vi.mock("@/components/layout/topbar", () => ({ Topbar: () => <header /> }));
vi.mock("@/components/anagrafica/AnprStatusCard", () => ({ AnprStatusCard: () => null }));
vi.mock("@/components/utenze/utenze-meter-readings-section", () => ({ UtenzeMeterReadingsSection: () => null }));
vi.mock("@/components/utenze/utenze-payment-notices-section", () => ({ UtenzePaymentNoticesSection: () => null }));
vi.mock("@/components/utenze/utenze-terreni-colture-section", () => ({ UtenzeTerreniColtureSection: () => null }));
vi.mock("@/components/utenze/utenze-domande-irrigue-section", () => ({ UtenzeDomandeIrrigueSection: () => null }));

const documentFixture: AnagraficaDocument = {
  id: "doc-A", filename: "report.pdf", relative_path: "report.pdf", nas_path: "/archive/report.pdf",
  extension: ".pdf", is_pdf: true, doc_type: "visura", classification_source: "archive",
  smart_category: "cadastral", smart_category_label: "Visure e catasto", smart_priority: 60,
  smart_confidence: 0.85, smart_reason: null, content_classification_status: "not_started",
  content_category: null, content_category_label: null, content_confidence: null, content_reason: null,
  content_excerpt: null, content_classification_source: null, content_classified_at: null,
  content_classification_error: null, warnings: [],
};
const catastoFixture: AnagraficaCatastoDocument = {
  id: "cat-A", request_id: null, comune: "ORISTANO", foglio: "1", particella: "2",
  subalterno: null, catasto: "Terreni", tipo_visura: "Sintetica", filename: "catasto.pdf",
  codice_fiscale: "RSSMRA80A01H501U", created_at: "2026-10-01T00:00:00Z",
};
const subjectFixture: AnagraficaSubjectDetail = {
  id: "subject-1", subject_type: "person", status: "active", source_system: "campaign-f02",
  source_external_id: null, source_name_raw: "Rossi Mario", nas_folder_path: null, nas_folder_letter: null,
  requires_review: false, imported_at: null, created_at: "2026-10-11T00:00:00Z", updated_at: "2026-10-11T00:00:00Z",
  person: {
    subject_id: "subject-1", cognome: "Rossi", nome: "Mario", codice_fiscale: "RSSMRA80A01H501U",
    anpr_id: null, stato_anpr: null, data_decesso: null, luogo_decesso_comune: null,
    last_anpr_check_at: null, last_c030_check_at: null, data_nascita: null, comune_nascita: null,
    indirizzo: null, comune_residenza: null, cap: null, email: null, telefono: null, note: null,
    created_at: "2026-10-11T00:00:00Z", updated_at: "2026-10-11T00:00:00Z",
  },
  company: null, documents: [documentFixture], audit_log: [], catasto_documents: [catastoFixture],
};

const originalCreate = Object.getOwnPropertyDescriptor(URL, "createObjectURL");
const originalRevoke = Object.getOwnPropertyDescriptor(URL, "revokeObjectURL");

async function ready() {
  render(<UtenzeSubjectDetailPage />);
  await screen.findByText("Preview NAS ready");
  await act(async () => {});
}
function previewButtonOf(filename: string, section: string): HTMLElement {
  const article = screen.getByText(section).closest("article");
  if (!article) throw new Error("Missing document article");
  const row = within(article).getByText(filename).closest<HTMLElement>('[role="button"]');
  if (!row) throw new Error("Missing document row");
  return within(row).getByRole("button", { name: "Preview" });
}
// The opener is focused explicitly before the click, as a browser does for a focusable control.
async function openPreviewFrom(opener: HTMLElement, filename: string): Promise<HTMLElement> {
  opener.focus();
  fireEvent.click(opener);
  const dialog = await screen.findByRole("dialog", { name: "Anteprima documento" });
  await within(dialog).findByTitle(filename);
  await waitFor(() => expect(within(dialog).queryByText("Caricamento anteprima...")).not.toBeInTheDocument());
  return dialog;
}
function closeButtonOf(dialog: HTMLElement): HTMLElement {
  return within(dialog).getByRole("button", { name: "Chiudi" });
}

beforeEach(() => {
  vi.resetAllMocks();
  window.history.replaceState(null, "", "/utenze/subject-1");
  Object.defineProperty(URL, "createObjectURL", { configurable: true, writable: true, value: vi.fn(() => "blob:f02-1") });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, writable: true, value: vi.fn() });
  api.getStoredAccessToken.mockReturnValue("campaign-token");
  api.getCurrentUser.mockResolvedValue({ enabled_modules: ["utenze"], role: "viewer" });
  api.getMyPermissions.mockResolvedValue({ granted_keys: [] });
  api.getUtenzeSubject.mockResolvedValue(subjectFixture);
  api.getUtenzeSubjectPaymentNotices.mockResolvedValue([]);
  api.getUtenzeSubjectNasImportStatus.mockResolvedValue({
    can_import_from_nas: false, missing_in_nas: true, matched_folder_path: null,
    matched_folder_name: null, total_files_in_nas: 0, pending_files_in_nas: 0, message: "Preview NAS ready",
  });
  api.downloadUtenzeDocumentBlob.mockResolvedValue(new Blob(["%PDF"]));
  api.downloadCatastoDocumentBlob.mockResolvedValue(new Blob(["%PDF"]));
});
afterEach(() => {
  cleanup(); vi.restoreAllMocks();
  if (originalCreate) Object.defineProperty(URL, "createObjectURL", originalCreate);
  else Reflect.deleteProperty(URL, "createObjectURL");
  if (originalRevoke) Object.defineProperty(URL, "revokeObjectURL", originalRevoke);
  else Reflect.deleteProperty(URL, "revokeObjectURL");
});

describe("Utenze detail document preview dialog (F02)", () => {
  test("preview overlay is a labelled modal dialog that takes focus and returns it on close", async () => {
    await ready();
    const opener = previewButtonOf("report.pdf", "Documenti associati");
    const dialog = await openPreviewFrom(opener, "report.pdf");

    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAccessibleName("Anteprima documento");
    expect(document.getElementById("utenze-detail-document-preview-title")).toHaveTextContent("Anteprima documento");
    expect(closeButtonOf(dialog)).toHaveFocus();
    expect(within(dialog).getByRole("link", { name: "Scarica" })).toHaveAttribute("href", "blob:f02-1");

    fireEvent.click(closeButtonOf(dialog));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  test("Escape closes the preview dialog and returns focus to the opener", async () => {
    await ready();
    const opener = previewButtonOf("report.pdf", "Documenti associati");
    const dialog = await openPreviewFrom(opener, "report.pdf");
    expect(closeButtonOf(dialog)).toHaveFocus();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  test("catasto preview uses the same dialog and restores focus to its opener", async () => {
    await ready();
    const opener = previewButtonOf("catasto.pdf", "Correlazioni Catasto");
    const dialog = await openPreviewFrom(opener, "catasto.pdf");
    expect(closeButtonOf(dialog)).toHaveFocus();

    fireEvent.click(closeButtonOf(dialog));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });
});
