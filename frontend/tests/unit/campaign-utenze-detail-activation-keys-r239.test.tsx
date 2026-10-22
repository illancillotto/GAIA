import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import UtenzeSubjectDetailPage from "@/app/utenze/[id]/page";
import type {
  AnagraficaCatastoDocument,
  AnagraficaCompany,
  AnagraficaDocument,
  AnagraficaSubjectDetail,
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
  downloadCatastoDocumentBlob: vi.fn<typeof import("@/lib/api").downloadCatastoDocumentBlob>(),
  downloadUtenzeDocumentBlob: vi.fn<typeof import("@/lib/api").downloadUtenzeDocumentBlob>(),
  sendPresenceHeartbeat: vi.fn<typeof import("@/lib/api").sendPresenceHeartbeat>(),
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "subject-r239" }), useRouter: () => api.router,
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
  downloadCatastoDocumentBlob: api.downloadCatastoDocumentBlob,
  downloadUtenzeDocumentBlob: api.downloadUtenzeDocumentBlob,
  sendPresenceHeartbeat: api.sendPresenceHeartbeat,
}));

const token = "r239-activation-token";
const timestamp = "2026-10-22T08:00:00Z";

function userFixture(): CurrentUser {
  return {
    id: 239, username: "r239", email: "r239@example.invalid", role: "viewer", is_active: true,
    module_accessi: false, module_rete: false, module_inventario: false, module_catasto: false,
    module_utenze: true, module_operazioni: false, module_riordino: false,
    module_ruolo: false, module_presenze: false, enabled_modules: ["utenze"],
  };
}
function companyFixture(): AnagraficaCompany {
  return {
    subject_id: "subject-r239", ragione_sociale: "Azienda R239", partita_iva: "12345678901",
    codice_fiscale: null, forma_giuridica: null, sede_legale: null, comune_sede: null,
    cap: null, email_pec: null, telefono: null, note: null, created_at: timestamp, updated_at: timestamp,
  };
}
function documentFixture(): AnagraficaDocument {
  return {
    id: "document-r239", filename: "activation-r239.pdf", relative_path: "activation-r239.pdf",
    nas_path: "/archive/R/activation-r239.pdf", extension: ".pdf", is_pdf: true,
    doc_type: "altro", classification_source: "manual", smart_category: "other",
    smart_category_label: "Altro da classificare", smart_priority: 10, smart_confidence: 0.2, smart_reason: null,
    content_classification_status: "not_started", content_category: null,
    content_category_label: null, content_confidence: null, content_reason: null,
    content_excerpt: null, content_classification_source: null, content_classified_at: null,
    content_classification_error: null, warnings: [],
  };
}
function catastoFixture(): AnagraficaCatastoDocument {
  return {
    id: "catasto-r239", request_id: null, comune: "ORISTANO", foglio: "12", particella: "345",
    subalterno: null, catasto: "Fabbricati", tipo_visura: "Sintetica", filename: "catasto-r239.pdf",
    codice_fiscale: "RSSMRA80A01H501U", created_at: timestamp,
  };
}
function subjectFixture(): AnagraficaSubjectDetail {
  return {
    id: "subject-r239", subject_type: "company", status: "active", source_system: "campaign-r239",
    source_external_id: null, source_name_raw: "Azienda R239", nas_folder_path: null,
    nas_folder_letter: null, requires_review: false, imported_at: null,
    created_at: timestamp, updated_at: timestamp, person: null, company: companyFixture(),
    documents: [documentFixture()], catasto_documents: [catastoFixture()], audit_log: [],
  };
}
async function ready() {
  api.getUtenzeSubject.mockResolvedValue(subjectFixture());
  render(<UtenzeSubjectDetailPage />);
  await screen.findByText("R239 NAS pronto");
  await act(async () => {});
}
function article(title: string) {
  const node = screen.getByText(title, { exact: true }).closest("article");
  if (!(node instanceof HTMLElement)) throw new Error(`Missing real article ${title}`);
  return within(node);
}
function rowOf(scope: ReturnType<typeof within>, filename: string): HTMLElement {
  const row = scope.getByText(filename).closest<HTMLElement>('[role="button"]');
  if (!row) throw new Error(`Missing real row for ${filename}`);
  return row;
}
function openManualDropZone(): { target: HTMLElement; chosen: ReturnType<typeof vi.fn> } {
  fireEvent.click(screen.getByRole("button", { name: "Modifica" }));
  fireEvent.click(screen.getByRole("button", { name: "Abilita modifica" }));
  fireEvent.click(screen.getByRole("button", { name: "Nessun dato rilevato nel NAS, importa manualmente" }));
  const target = screen.getByRole("button", { name: "Trascina qui i file o clicca per selezionarli" });
  const input = target.querySelector<HTMLInputElement>('input[type="file"]')
    ?? target.parentElement?.querySelector<HTMLInputElement>('input[type="file"]');
  if (!input) throw new Error("Missing native file input");
  const chosen = vi.fn();
  input.addEventListener("click", chosen);
  return { target, chosen };
}

beforeEach(() => {
  vi.resetAllMocks();
  window.history.replaceState(null, "", "/utenze/subject-r239?embedded=1");
  api.getStoredAccessToken.mockReturnValue(token);
  api.getCurrentUser.mockResolvedValue(userFixture());
  api.getMyPermissions.mockResolvedValue({ sections: [], granted_keys: [] });
  api.getUtenzeSubjectPaymentNotices.mockResolvedValue([]);
  api.getUtenzeSubjectNasImportStatus.mockResolvedValue({
    can_import_from_nas: false, missing_in_nas: true, matched_folder_path: null,
    matched_folder_name: null, total_files_in_nas: 0, pending_files_in_nas: 0, message: "R239 NAS pronto",
  });
  api.downloadUtenzeDocumentBlob.mockReturnValue(new Promise<Blob>(() => {}));
  api.downloadCatastoDocumentBlob.mockReturnValue(new Promise<Blob>(() => {}));
  api.sendPresenceHeartbeat.mockResolvedValue({ ok: true, last_seen_at: timestamp });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("R239 Enter/Space activation of the subject detail keyboard targets", () => {
  test.each(["Enter", " "])("%s on a document row prevents default and previews it once", async (key) => {
    await ready();
    const row = rowOf(article("Documenti associati"), "activation-r239.pdf");
    expect(fireEvent.keyDown(row, { key })).toBe(false);
    expect(api.downloadUtenzeDocumentBlob).toHaveBeenCalledExactlyOnceWith(token, "document-r239");
    expect(api.downloadCatastoDocumentBlob).not.toHaveBeenCalled();
  });

  test.each(["Enter", " "])("%s on a Catasto row prevents default and previews it once", async (key) => {
    await ready();
    const row = rowOf(article("Correlazioni Catasto"), "catasto-r239.pdf");
    expect(fireEvent.keyDown(row, { key })).toBe(false);
    expect(api.downloadCatastoDocumentBlob).toHaveBeenCalledExactlyOnceWith(token, "catasto-r239");
    expect(api.downloadUtenzeDocumentBlob).not.toHaveBeenCalled();
  });

  test.each(["Enter", " "])("%s on the manual drop zone prevents default and opens the chooser once", async (key) => {
    await ready();
    const { target, chosen } = openManualDropZone();
    expect(fireEvent.keyDown(target, { key })).toBe(false);
    expect(chosen).toHaveBeenCalledTimes(1);
  });

  test.each(["a", "Tab", "ArrowDown"])("non-activation key %s keeps the default and activates nothing", async (key) => {
    await ready();
    expect(fireEvent.keyDown(rowOf(article("Documenti associati"), "activation-r239.pdf"), { key })).toBe(true);
    expect(fireEvent.keyDown(rowOf(article("Correlazioni Catasto"), "catasto-r239.pdf"), { key })).toBe(true);
    const { target, chosen } = openManualDropZone();
    expect(fireEvent.keyDown(target, { key })).toBe(true);
    expect(chosen).not.toHaveBeenCalled();
    expect(api.downloadUtenzeDocumentBlob).not.toHaveBeenCalled();
    expect(api.downloadCatastoDocumentBlob).not.toHaveBeenCalled();
  });
});
