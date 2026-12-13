import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import UtenzeSubjectDetailPage from "@/app/utenze/[id]/page";
import type {
  AnagraficaCompany,
  AnagraficaDocument,
  AnagraficaPerson,
  AnagraficaSubjectDetail,
  AnagraficaSubjectNasImportStatus,
  CurrentUser,
} from "@/types/api";

const api = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn() },
  getStoredAccessToken: vi.fn(), clearStoredAccessToken: vi.fn(),
  getCurrentUser: vi.fn<typeof import("@/lib/api").getCurrentUser>(),
  getMyPermissions: vi.fn<typeof import("@/lib/api").getMyPermissions>(),
  getUtenzeSubject: vi.fn<typeof import("@/lib/api").getUtenzeSubject>(),
  getUtenzeSubjectPaymentNotices: vi.fn<typeof import("@/lib/api").getUtenzeSubjectPaymentNotices>(),
  getUtenzeSubjectNasImportStatus: vi.fn<typeof import("@/lib/api").getUtenzeSubjectNasImportStatus>(),
  getUtenzeAnprStatus: vi.fn<typeof import("@/lib/api").getUtenzeAnprStatus>(),
  importUtenzeSubjectFromNas: vi.fn<typeof import("@/lib/api").importUtenzeSubjectFromNas>(),
  downloadUtenzeDocumentBlob: vi.fn<typeof import("@/lib/api").downloadUtenzeDocumentBlob>(),
  sendPresenceHeartbeat: vi.fn<typeof import("@/lib/api").sendPresenceHeartbeat>(),
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "subject-r224" }), useRouter: () => api.router,
  useSearchParams: () => new URLSearchParams(window.location.search),
  usePathname: () => window.location.pathname,
}));
vi.mock("@/lib/auth", () => ({
  getStoredAccessToken: api.getStoredAccessToken, clearStoredAccessToken: api.clearStoredAccessToken,
}));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getCurrentUser: api.getCurrentUser, getMyPermissions: api.getMyPermissions,
  getUtenzeSubject: api.getUtenzeSubject,
  getUtenzeSubjectPaymentNotices: api.getUtenzeSubjectPaymentNotices,
  getUtenzeSubjectNasImportStatus: api.getUtenzeSubjectNasImportStatus,
  getUtenzeAnprStatus: api.getUtenzeAnprStatus,
  importUtenzeSubjectFromNas: api.importUtenzeSubjectFromNas,
  downloadUtenzeDocumentBlob: api.downloadUtenzeDocumentBlob,
  sendPresenceHeartbeat: api.sendPresenceHeartbeat,
}));

const token = "r224-token";
const timestamp = "2026-10-22T08:00:00Z";
const nasMessage = "R224 NAS pronto";
const readOnlyClasses = "bg-gray-50 text-gray-500";

function userFixture(): CurrentUser {
  return {
    id: 224, username: "r224", email: "r224@example.invalid", role: "viewer", is_active: true,
    module_accessi: false, module_rete: false, module_inventario: false, module_catasto: false,
    module_utenze: true, module_operazioni: false, module_riordino: false,
    module_ruolo: false, module_presenze: false, enabled_modules: ["utenze"],
  };
}
function companyFixture(): AnagraficaCompany {
  return {
    subject_id: "subject-r224", ragione_sociale: "Azienda R224", partita_iva: "12345678901",
    codice_fiscale: null, forma_giuridica: null, sede_legale: null, comune_sede: null,
    cap: null, email_pec: null, telefono: null, note: "nota azienda", created_at: timestamp, updated_at: timestamp,
  };
}
function personFixture(): AnagraficaPerson {
  return {
    subject_id: "subject-r224", cognome: "Rossi", nome: "Mario", codice_fiscale: "RSSMRA80A01H501U",
    anpr_id: null, stato_anpr: null, data_decesso: null, luogo_decesso_comune: null,
    last_anpr_check_at: null, last_c030_check_at: null, data_nascita: null,
    comune_nascita: null, indirizzo: null, comune_residenza: null, cap: null,
    email: null, telefono: null, note: "nota persona", created_at: timestamp, updated_at: timestamp,
  };
}
function subjectFixture(overrides: Partial<AnagraficaSubjectDetail> = {}): AnagraficaSubjectDetail {
  return {
    id: "subject-r224", subject_type: "company", status: "active", source_system: "campaign-r224",
    source_external_id: null, source_name_raw: "Azienda R224", nas_folder_path: null,
    nas_folder_letter: null, requires_review: false, imported_at: null,
    created_at: timestamp, updated_at: timestamp, person: null, company: companyFixture(),
    documents: [], catasto_documents: [], audit_log: [], ...overrides,
  };
}
function personSubject(): AnagraficaSubjectDetail {
  return subjectFixture({ subject_type: "person", source_name_raw: "Rossi Mario", person: personFixture(), company: null });
}
function documentFixture(overrides: Partial<AnagraficaDocument> = {}): AnagraficaDocument {
  return {
    id: "document-r224", filename: "report-r224.pdf", relative_path: "report-r224.pdf",
    nas_path: "/archive/R/report-r224.pdf", extension: ".pdf", is_pdf: true,
    doc_type: "altro", classification_source: "manual", smart_category: "other",
    smart_category_label: "Altro da classificare", smart_priority: 10, smart_confidence: 0.2, smart_reason: null,
    content_classification_status: "not_started", content_category: null,
    content_category_label: null, content_confidence: null, content_reason: null,
    content_excerpt: null, content_classification_source: null, content_classified_at: null,
    content_classification_error: null, warnings: [], ...overrides,
  };
}
function nasStatus(overrides: Partial<AnagraficaSubjectNasImportStatus> = {}): AnagraficaSubjectNasImportStatus {
  return {
    can_import_from_nas: false, missing_in_nas: true, matched_folder_path: null,
    matched_folder_name: null, total_files_in_nas: 0, pending_files_in_nas: 0, message: nasMessage,
    ...overrides,
  };
}
async function ready(subject = subjectFixture()) {
  api.getUtenzeSubject.mockResolvedValue(subject);
  render(<UtenzeSubjectDetailPage />);
  await screen.findByText(nasMessage);
  await act(async () => {});
}
function enableEditing() {
  fireEvent.click(screen.getByRole("button", { name: "Modifica" }));
  fireEvent.click(screen.getByRole("button", { name: "Abilita modifica" }));
  expect(screen.getByText("Modalità modifica attiva")).toBeVisible();
}
function disableEditing() {
  fireEvent.click(screen.getByRole("button", { name: "Termina modifica" }));
  expect(screen.getByText("Sola lettura")).toBeVisible();
}
function headerImportButtons() {
  return screen.queryAllByRole("button", { name: "Aggiorna documenti" });
}
function manualImportButtons() {
  return screen.queryAllByRole("button", { name: "Nessun dato rilevato nel NAS, importa manualmente" });
}
function notesField() {
  const field = screen.getAllByLabelText("Note").find((node) => node.closest("article")?.textContent?.includes("Scheda anagrafica"));
  if (!(field instanceof HTMLTextAreaElement)) throw new Error("Missing subject notes textarea");
  return field;
}

const originalCreate = Object.getOwnPropertyDescriptor(URL, "createObjectURL");
const originalRevoke = Object.getOwnPropertyDescriptor(URL, "revokeObjectURL");

beforeEach(() => {
  vi.resetAllMocks();
  window.history.replaceState(null, "", "/utenze/subject-r224?embedded=1");
  Object.defineProperty(URL, "createObjectURL", { configurable: true, writable: true, value: vi.fn(() => "blob:r224") });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, writable: true, value: vi.fn() });
  api.getStoredAccessToken.mockReturnValue(token);
  api.getCurrentUser.mockResolvedValue(userFixture());
  api.getMyPermissions.mockResolvedValue({ sections: [], granted_keys: [] });
  api.getUtenzeSubjectPaymentNotices.mockResolvedValue([]);
  api.getUtenzeSubjectNasImportStatus.mockResolvedValue(nasStatus());
  api.getUtenzeAnprStatus.mockResolvedValue({
    subject_id: "subject-r224", anpr_id: null, stato_anpr: null, data_decesso: null,
    luogo_decesso_comune: null, last_anpr_check_at: null, last_c030_check_at: null,
  });
  api.importUtenzeSubjectFromNas.mockResolvedValue({
    subject_id: "subject-r224", matched_folder_path: "/archive/R/R224", matched_folder_name: "R224",
    imported_documents: 1, created_documents: 1, updated_documents: 0, skipped_documents: 0,
  } as Awaited<ReturnType<typeof import("@/lib/api").importUtenzeSubjectFromNas>>);
  api.downloadUtenzeDocumentBlob.mockResolvedValue(new Blob(["bytes"]));
  api.sendPresenceHeartbeat.mockResolvedValue({ ok: true, last_seen_at: timestamp });
});
afterEach(() => {
  cleanup(); vi.restoreAllMocks();
  if (originalCreate) Object.defineProperty(URL, "createObjectURL", originalCreate);
  else Reflect.deleteProperty(URL, "createObjectURL");
  if (originalRevoke) Object.defineProperty(URL, "revokeObjectURL", originalRevoke);
  else Reflect.deleteProperty(URL, "revokeObjectURL");
});

describe("R224 header NAS import action", () => {
  test("importable folder without pending files: shown only in edit mode, once", async () => {
    api.getUtenzeSubjectNasImportStatus.mockResolvedValue(nasStatus({ can_import_from_nas: true, missing_in_nas: false, pending_files_in_nas: 0 }));
    await ready();

    expect(headerImportButtons()).toHaveLength(0);
    enableEditing();
    expect(headerImportButtons()).toHaveLength(1);
    expect(manualImportButtons()).toHaveLength(0);
    disableEditing();
    expect(headerImportButtons()).toHaveLength(0);
  });

  test("importable folder with pending files: shown once in both modes and it imports", async () => {
    api.getUtenzeSubjectNasImportStatus.mockResolvedValue(nasStatus({ can_import_from_nas: true, missing_in_nas: false, pending_files_in_nas: 3 }));
    await ready();

    expect(headerImportButtons()).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Aggiorna documenti (3)" })).toBeVisible();
    enableEditing();
    expect(headerImportButtons()).toHaveLength(1);
    expect(manualImportButtons()).toHaveLength(0);

    fireEvent.click(headerImportButtons()[0]);
    expect(await screen.findByText(/Import NAS completato da R224/)).toBeVisible();
    expect(api.importUtenzeSubjectFromNas).toHaveBeenCalledExactlyOnceWith(token, "subject-r224");
  });

  test("pending files without an importable folder never show the action", async () => {
    api.getUtenzeSubjectNasImportStatus.mockResolvedValue(nasStatus({ can_import_from_nas: false, pending_files_in_nas: 5 }));
    await ready();

    expect(headerImportButtons()).toHaveLength(0);
    expect(manualImportButtons()).toHaveLength(0);
    enableEditing();
    expect(headerImportButtons()).toHaveLength(0);
    expect(manualImportButtons()).toHaveLength(1);
  });

  test("the action is disabled while an import is running", async () => {
    let finish: () => void = () => {};
    api.importUtenzeSubjectFromNas.mockImplementation(() => new Promise((resolve) => {
      finish = () => resolve({
        subject_id: "subject-r224", matched_folder_path: "/archive/R/R224", matched_folder_name: "R224",
        imported_documents: 0, created_documents: 0, updated_documents: 0, skipped_documents: 0,
      } as Awaited<ReturnType<typeof import("@/lib/api").importUtenzeSubjectFromNas>>);
    }));
    api.getUtenzeSubjectNasImportStatus.mockResolvedValue(nasStatus({ can_import_from_nas: true, missing_in_nas: false, pending_files_in_nas: 0 }));
    await ready();
    enableEditing();

    fireEvent.click(headerImportButtons()[0]);
    const running = screen.getByRole("button", { name: "Aggiornamento..." });
    expect(running).toBeDisabled();
    await act(async () => { finish(); });
    await waitFor(() => expect(headerImportButtons()).toHaveLength(1));
  });
});

describe("R224 subject notes textarea read-only styling", () => {
  test.each([
    ["person", personSubject, "nota persona"],
    ["company", subjectFixture, "nota azienda"],
  ] as const)("%s notes use the read-only classes only outside edit mode", async (_kind, build, note) => {
    await ready(build());

    expect(notesField()).toHaveValue(note);
    expect(notesField().className).toBe(`form-textarea mt-1 min-h-16 ${readOnlyClasses}`);
    expect(notesField()).toHaveAttribute("readonly");
    enableEditing();
    expect(notesField().className).toBe("form-textarea mt-1 min-h-16");
    expect(notesField()).not.toHaveAttribute("readonly");
  });
});

describe("R224 preview kinds resolved directly from the document", () => {
  function openPreview(filename: string) {
    const articleNode = screen.getByText("Documenti associati").closest("article");
    if (!(articleNode instanceof HTMLElement)) throw new Error("Missing documents article");
    const row = within(articleNode).getByText(filename).closest<HTMLElement>('[role="button"]');
    if (!row) throw new Error("Missing document row");
    fireEvent.click(within(row).getByRole("button", { name: "Preview" }));
  }

  test("pdf documents render an iframe", async () => {
    await ready(subjectFixture({ documents: [documentFixture()] }));
    openPreview("report-r224.pdf");
    const frame = await screen.findByTitle("report-r224.pdf");
    expect(frame.tagName).toBe("IFRAME");
    expect(frame).toHaveAttribute("src", "blob:r224");
  });

  test("image documents render an image", async () => {
    await ready(subjectFixture({ documents: [documentFixture({ filename: "photo-r224.png", extension: ".png", is_pdf: false })] }));
    openPreview("photo-r224.png");
    const image = await screen.findByAltText("photo-r224.png");
    expect(image.tagName).toBe("IMG");
    expect(screen.queryByText("Anteprima inline non disponibile per questo formato.")).not.toBeInTheDocument();
  });

  test("unsupported documents fall back to the download body", async () => {
    await ready(subjectFixture({ documents: [documentFixture({ filename: "archive-r224.zip", extension: ".zip", is_pdf: false })] }));
    openPreview("archive-r224.zip");
    expect(await screen.findByText("Anteprima inline non disponibile per questo formato.")).toBeVisible();
    expect(screen.getByRole("link", { name: "Scarica documento" })).toHaveAttribute("href", "blob:r224");
    expect(screen.queryByTitle("archive-r224.zip")).not.toBeInTheDocument();
  });
});
