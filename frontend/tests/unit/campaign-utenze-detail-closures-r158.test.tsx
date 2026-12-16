import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import UtenzeSubjectDetailPage from "@/app/utenze/[id]/page";
import type {
  AnagraficaCompany,
  AnagraficaDocument,
  AnagraficaPerson,
  AnagraficaSubjectDetail,
  CurrentUser,
  ElaborazioneBatchDetail,
} from "@/types/api";

// Comportamento a servizio attivo: la sospensione è coperta da sister-suspended-requests.test.tsx.
vi.mock("@/lib/sister-service", () => ({ SISTER_REQUESTS_SUSPENDED: false }));

const api = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn() },
  getStoredAccessToken: vi.fn(), clearStoredAccessToken: vi.fn(),
  getCurrentUser: vi.fn<typeof import("@/lib/api").getCurrentUser>(),
  getMyPermissions: vi.fn<typeof import("@/lib/api").getMyPermissions>(),
  getUtenzeSubject: vi.fn<typeof import("@/lib/api").getUtenzeSubject>(),
  getUtenzeSubjectPaymentNotices: vi.fn<typeof import("@/lib/api").getUtenzeSubjectPaymentNotices>(),
  getUtenzeSubjectNasImportStatus: vi.fn<typeof import("@/lib/api").getUtenzeSubjectNasImportStatus>(),
  getUtenzeAnprStatus: vi.fn<typeof import("@/lib/api").getUtenzeAnprStatus>(),
  updateUtenzeSubject: vi.fn<typeof import("@/lib/api").updateUtenzeSubject>(),
  deleteUtenzeDocument: vi.fn<typeof import("@/lib/api").deleteUtenzeDocument>(),
  createElaborazioneRichiesta: vi.fn<typeof import("@/lib/api").createElaborazioneRichiesta>(),
  sendPresenceHeartbeat: vi.fn<typeof import("@/lib/api").sendPresenceHeartbeat>(),
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "subject-r158" }), useRouter: () => api.router,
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
  updateUtenzeSubject: api.updateUtenzeSubject,
  deleteUtenzeDocument: api.deleteUtenzeDocument,
  createElaborazioneRichiesta: api.createElaborazioneRichiesta,
  sendPresenceHeartbeat: api.sendPresenceHeartbeat,
}));

const token = "r158-residual-token";
const timestamp = "2026-10-21T08:00:00Z";

function userFixture(): CurrentUser {
  return {
    id: 158, username: "r158", email: "r158@example.invalid", role: "viewer", is_active: true,
    module_accessi: false, module_rete: false, module_inventario: false, module_catasto: false,
    module_utenze: true, module_operazioni: false, module_riordino: false,
    module_ruolo: false, module_presenze: false, enabled_modules: ["utenze"],
  };
}
function companyFixture(): AnagraficaCompany {
  return {
    subject_id: "subject-r158", ragione_sociale: "Azienda R158", partita_iva: "12345678901",
    codice_fiscale: null, forma_giuridica: null, sede_legale: null, comune_sede: null,
    cap: null, email_pec: null, telefono: null, note: null, created_at: timestamp, updated_at: timestamp,
  };
}
function personFixture(overrides: Partial<AnagraficaPerson> = {}): AnagraficaPerson {
  return {
    subject_id: "subject-r158", cognome: "Rossi", nome: "Mario", codice_fiscale: "RSSMRA80A01H501U",
    anpr_id: null, stato_anpr: null, data_decesso: null, luogo_decesso_comune: null,
    last_anpr_check_at: null, last_c030_check_at: null, data_nascita: null,
    comune_nascita: null, indirizzo: null, comune_residenza: null, cap: null,
    email: null, telefono: null, note: null, created_at: timestamp, updated_at: timestamp,
    ...overrides,
  };
}
function subjectFixture(overrides: Partial<AnagraficaSubjectDetail> = {}): AnagraficaSubjectDetail {
  return {
    id: "subject-r158", subject_type: "company", status: "active", source_system: "campaign-r158",
    source_external_id: null, source_name_raw: "Azienda R158", nas_folder_path: null,
    nas_folder_letter: null, requires_review: false, imported_at: null,
    created_at: timestamp, updated_at: timestamp, person: null, company: companyFixture(),
    documents: [], catasto_documents: [], audit_log: [], ...overrides,
  };
}
function documentFixture(overrides: Partial<AnagraficaDocument> = {}): AnagraficaDocument {
  return {
    id: "document-r158", filename: "residual-r158.pdf", relative_path: "residual-r158.pdf",
    nas_path: "/archive/R/residual-r158.pdf", extension: ".pdf", is_pdf: true,
    doc_type: "altro", classification_source: "manual", smart_category: "other",
    smart_category_label: "Altro da classificare", smart_priority: 10, smart_confidence: 0.2, smart_reason: null,
    content_classification_status: "not_started", content_category: null,
    content_category_label: null, content_confidence: null, content_reason: null,
    content_excerpt: null, content_classification_source: null, content_classified_at: null,
    content_classification_error: null, warnings: [], ...overrides,
  };
}
function batchFixture(): ElaborazioneBatchDetail {
  return {
    id: "batch-r158", user_id: 158, name: "Visura batch-r158", status: "pending", total_items: 1,
    completed_items: 0, failed_items: 0, skipped_items: 0, not_found_items: 0,
    source_filename: null, current_operation: null, report_json_path: null, report_md_path: null,
    created_at: timestamp, started_at: null, completed_at: null, requests: [],
  };
}
function personSubject(person = personFixture()): AnagraficaSubjectDetail {
  return subjectFixture({ subject_type: "person", source_name_raw: "Rossi Mario", person, company: null });
}
async function ready(subject = subjectFixture()) {
  api.getUtenzeSubject.mockResolvedValue(subject);
  render(<UtenzeSubjectDetailPage />);
  await screen.findByText("R158 NAS pronto");
  await act(async () => {});
}
function enableEditing() {
  fireEvent.click(screen.getByRole("button", { name: "Modifica" }));
  fireEvent.click(screen.getByRole("button", { name: "Abilita modifica" }));
  expect(screen.getByText("Modalità modifica attiva")).toBeVisible();
}
function article(title: string) {
  const node = screen.getByText(title, { exact: true }).closest("article");
  if (!(node instanceof HTMLElement)) throw new Error(`Missing real article ${title}`);
  return within(node);
}
function documentRow(filename: string) {
  const row = article("Documenti associati").getByText(filename).closest<HTMLElement>('[role="button"]');
  if (!row) throw new Error(`Missing real document row ${filename}`);
  return within(row);
}

beforeEach(() => {
  vi.resetAllMocks();
  window.history.replaceState(null, "", "/utenze/subject-r158?embedded=1");
  api.getStoredAccessToken.mockReturnValue(token);
  api.getCurrentUser.mockResolvedValue(userFixture());
  api.getMyPermissions.mockResolvedValue({ sections: [], granted_keys: [] });
  api.getUtenzeSubjectPaymentNotices.mockResolvedValue([]);
  api.getUtenzeSubjectNasImportStatus.mockResolvedValue({
    can_import_from_nas: false, missing_in_nas: true, matched_folder_path: null,
    matched_folder_name: null, total_files_in_nas: 0, pending_files_in_nas: 0, message: "R158 NAS pronto",
  });
  api.getUtenzeAnprStatus.mockResolvedValue({
    subject_id: "subject-r158", anpr_id: null, stato_anpr: null, data_decesso: null,
    luogo_decesso_comune: null, last_anpr_check_at: null, last_c030_check_at: null,
  });
  api.sendPresenceHeartbeat.mockResolvedValue({ ok: true, last_seen_at: timestamp });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("R158 subject actions always act on the subject of the rendered page", () => {
  test("a Visura request after a save that changed the codice fiscale sends the saved identifier", async () => {
    const subject = personSubject();
    api.updateUtenzeSubject.mockResolvedValue(personSubject(personFixture({ codice_fiscale: "VRDLGU75B02G113X" })));
    api.createElaborazioneRichiesta.mockResolvedValue(batchFixture());
    await ready(subject);

    enableEditing();
    fireEvent.change(screen.getByLabelText("Codice fiscale"), { target: { value: "VRDLGU75B02G113X" } });
    fireEvent.click(screen.getByRole("button", { name: "Salva scheda" }));
    expect(await screen.findByText("Scheda soggetto aggiornata.")).toBeVisible();
    await screen.findByText("Sola lettura");

    fireEvent.click(screen.getByRole("button", { name: "Richiedi visura" }));
    await waitFor(() => expect(api.createElaborazioneRichiesta).toHaveBeenCalledTimes(1));
    expect(api.createElaborazioneRichiesta).toHaveBeenCalledExactlyOnceWith(token, {
      search_mode: "soggetto", tipo_visura: "Sintetica", subject_kind: "PF",
      subject_id: "VRDLGU75B02G113X", request_type: "ATTUALITA", intestazione: "Rossi Mario",
    });
  });

  test("a second save after the backend reclassified the subject as company sends the company payload", async () => {
    api.updateUtenzeSubject
      .mockResolvedValueOnce(subjectFixture())
      .mockResolvedValueOnce(subjectFixture());
    await ready(personSubject());

    enableEditing();
    fireEvent.click(screen.getByRole("button", { name: "Salva scheda" }));
    expect(await screen.findByText("Scheda soggetto aggiornata.")).toBeVisible();
    await screen.findByText("Sola lettura");
    expect(api.updateUtenzeSubject.mock.calls[0]?.[2]).toHaveProperty("person");
    expect(api.updateUtenzeSubject.mock.calls[0]?.[2]).not.toHaveProperty("company");

    enableEditing();
    fireEvent.click(screen.getByRole("button", { name: "Salva scheda" }));
    await waitFor(() => expect(api.updateUtenzeSubject).toHaveBeenCalledTimes(2));
    const secondPayload = api.updateUtenzeSubject.mock.calls[1]?.[2];
    expect(secondPayload).not.toHaveProperty("person");
    expect(secondPayload?.company).toMatchObject({ ragione_sociale: "Azienda R158", partita_iva: "12345678901" });
  });

  test("confirming the deletion removes the document chosen in the list, not another one", async () => {
    const first = documentFixture({ id: "document-r158-a", filename: "first-r158.pdf" });
    const second = documentFixture({ id: "document-r158-b", filename: "second-r158.pdf" });
    api.deleteUtenzeDocument.mockResolvedValue(undefined);
    await ready(subjectFixture({ documents: [first, second] }));
    api.getUtenzeSubject.mockResolvedValue(subjectFixture({ documents: [first] }));

    enableEditing();
    fireEvent.click(documentRow("second-r158.pdf").getByRole("button", { name: "Rimuovi" }));
    expect(screen.getByText("second-r158.pdf", { selector: "span" })).toBeVisible();
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: " secret-r158 " } });
    fireEvent.click(screen.getByRole("button", { name: "Elimina" }));

    expect(await screen.findByText("Documento eliminato.")).toBeVisible();
    expect(api.deleteUtenzeDocument).toHaveBeenCalledExactlyOnceWith(token, "document-r158-b", "secret-r158");
    expect(screen.queryByText("Cancellazione documento")).not.toBeInTheDocument();
  });
});
