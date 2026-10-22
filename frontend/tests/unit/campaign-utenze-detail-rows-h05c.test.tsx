import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import UtenzeSubjectDetailPage from "@/app/utenze/[id]/page";
import type {
  AnagraficaCompany,
  AnagraficaDocument,
  AnagraficaPerson,
  AnagraficaSubjectDetail,
  CurrentUser,
} from "@/types/api";

const api = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn() },
  getStoredAccessToken: vi.fn(),
  clearStoredAccessToken: vi.fn(),
  getCurrentUser: vi.fn<typeof import("@/lib/api").getCurrentUser>(),
  getMyPermissions: vi.fn<typeof import("@/lib/api").getMyPermissions>(),
  getUtenzeSubject: vi.fn<typeof import("@/lib/api").getUtenzeSubject>(),
  getUtenzeSubjectPaymentNotices: vi.fn<typeof import("@/lib/api").getUtenzeSubjectPaymentNotices>(),
  getUtenzeSubjectNasImportStatus: vi.fn<typeof import("@/lib/api").getUtenzeSubjectNasImportStatus>(),
  getUtenzeAnprStatus: vi.fn<typeof import("@/lib/api").getUtenzeAnprStatus>(),
  updateUtenzeDocument: vi.fn<typeof import("@/lib/api").updateUtenzeDocument>(),
  sendPresenceHeartbeat: vi.fn<typeof import("@/lib/api").sendPresenceHeartbeat>(),
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "subject-h05c" }),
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
  getUtenzeAnprStatus: api.getUtenzeAnprStatus,
  updateUtenzeDocument: api.updateUtenzeDocument,
  sendPresenceHeartbeat: api.sendPresenceHeartbeat,
}));

const token = "h05c-token";
const timestamp = "2026-10-22T08:00:00Z";
const nasMessage = "H05c NAS pronto";

function userFixture(): CurrentUser {
  return {
    id: 515,
    username: "h05c",
    email: "h05c@example.invalid",
    role: "viewer",
    is_active: true,
    module_accessi: false,
    module_rete: false,
    module_inventario: false,
    module_catasto: false,
    module_utenze: true,
    module_operazioni: false,
    module_riordino: false,
    module_ruolo: false,
    module_presenze: false,
    enabled_modules: ["utenze"],
  };
}

function companyFixture(): AnagraficaCompany {
  return {
    subject_id: "subject-h05c",
    ragione_sociale: "Azienda H05c",
    partita_iva: "12345678901",
    codice_fiscale: null,
    forma_giuridica: null,
    sede_legale: null,
    comune_sede: null,
    cap: null,
    email_pec: null,
    telefono: null,
    note: null,
    created_at: timestamp,
    updated_at: timestamp,
  };
}

function personFixture(overrides: Partial<AnagraficaPerson> = {}): AnagraficaPerson {
  return {
    subject_id: "subject-h05c",
    cognome: "Rossi",
    nome: "Maria",
    codice_fiscale: "RSSMRA80A41H501U",
    anpr_id: null,
    stato_anpr: null,
    data_decesso: "2020-01-02",
    luogo_decesso_comune: "Oristano",
    last_anpr_check_at: null,
    last_c030_check_at: null,
    data_nascita: null,
    comune_nascita: null,
    indirizzo: null,
    comune_residenza: null,
    cap: null,
    email: null,
    telefono: null,
    note: null,
    created_at: timestamp,
    updated_at: timestamp,
    ...overrides,
  };
}

function subjectFixture(overrides: Partial<AnagraficaSubjectDetail> = {}): AnagraficaSubjectDetail {
  return {
    id: "subject-h05c",
    subject_type: "company",
    status: "active",
    source_system: "campaign-h05c",
    source_external_id: null,
    source_name_raw: "Azienda H05c",
    nas_folder_path: null,
    nas_folder_letter: null,
    requires_review: false,
    imported_at: null,
    created_at: timestamp,
    updated_at: timestamp,
    person: null,
    company: companyFixture(),
    documents: [],
    catasto_documents: [],
    audit_log: [],
    ...overrides,
  };
}

function documentFixture(overrides: Partial<AnagraficaDocument> = {}): AnagraficaDocument {
  return {
    id: "document-h05c",
    filename: "doc-h05c.pdf",
    relative_path: "doc-h05c.pdf",
    nas_path: "/archive/H/doc-h05c.pdf",
    extension: ".pdf",
    is_pdf: true,
    doc_type: "altro",
    classification_source: "manual",
    smart_category: "other",
    smart_category_label: "Altro da classificare",
    smart_priority: 10,
    smart_confidence: 0.2,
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
  };
}

async function ready(subject = subjectFixture()) {
  api.getUtenzeSubject.mockResolvedValue(subject);
  if (subject.person) {
    const { stato_anpr, data_decesso, luogo_decesso_comune } = subject.person;
    api.getUtenzeAnprStatus.mockResolvedValue({
      subject_id: subject.id,
      anpr_id: null,
      stato_anpr,
      data_decesso,
      luogo_decesso_comune,
      last_anpr_check_at: null,
      last_c030_check_at: null,
    });
  }
  render(<UtenzeSubjectDetailPage />);
  await screen.findByText(nasMessage);
  await act(async () => {});
}

function enableEditing() {
  fireEvent.click(screen.getByRole("button", { name: "Modifica" }));
  fireEvent.click(screen.getByRole("button", { name: "Abilita modifica" }));
  expect(screen.getByText("Modalità modifica attiva")).toBeVisible();
}

function inputValue(label: string): string {
  return (screen.getByLabelText(label) as HTMLInputElement).value;
}

const documentTypeOptions = [
  ["ingiunzione", "Ingiunzione"],
  ["notifica", "Notifica"],
  ["estratto_debito", "Estratto debito"],
  ["pratica_interna", "Pratica interna"],
  ["visura", "Visura"],
  ["corrispondenza", "Corrispondenza"],
  ["contratto", "Contratto"],
  ["altro", "Altro"],
];

beforeEach(() => {
  vi.resetAllMocks();
  window.history.replaceState(null, "", "/utenze/subject-h05c?embedded=1");
  api.getStoredAccessToken.mockReturnValue(token);
  api.getCurrentUser.mockResolvedValue(userFixture());
  api.getMyPermissions.mockResolvedValue({ sections: [], granted_keys: [] });
  api.getUtenzeSubjectPaymentNotices.mockResolvedValue([]);
  api.getUtenzeSubjectNasImportStatus.mockResolvedValue({
    can_import_from_nas: false,
    missing_in_nas: true,
    matched_folder_path: null,
    matched_folder_name: null,
    total_files_in_nas: 0,
    pending_files_in_nas: 0,
    message: nasMessage,
  });
  api.sendPresenceHeartbeat.mockResolvedValue({ ok: true, last_seen_at: timestamp });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("H05c identity field labels", () => {
  test("a person subject labels the identity fields as surname, name and tax code", async () => {
    await ready(subjectFixture({ subject_type: "person", source_name_raw: "Rossi Maria", person: personFixture(), company: null }));

    expect(inputValue("Cognome / ragione sociale")).toBe("Rossi");
    expect(inputValue("Nome")).toBe("Maria");
    expect(inputValue("Codice fiscale")).toBe("RSSMRA80A41H501U");
    expect(screen.queryByLabelText("Ragione sociale")).toBeNull();
    expect(screen.queryByLabelText("Forma giuridica")).toBeNull();
    expect(screen.queryByLabelText("Partita IVA")).toBeNull();
  });

  test("a company subject labels the identity fields as business name, legal form and VAT number", async () => {
    await ready(subjectFixture({ company: { ...companyFixture(), forma_giuridica: "SRL", codice_fiscale: "CF-H05C" } }));

    expect(inputValue("Ragione sociale")).toBe("Azienda H05c");
    expect(inputValue("Forma giuridica")).toBe("SRL");
    expect(inputValue("Partita IVA")).toBe("12345678901");
    expect(inputValue("Codice fiscale")).toBe("CF-H05C");
    expect(screen.queryByLabelText("Cognome / ragione sociale")).toBeNull();
    expect(screen.queryByLabelText("Nome")).toBeNull();
  });

  test("a subject with both person and company uses the person labels", async () => {
    await ready(subjectFixture({ subject_type: "person", source_name_raw: "Rossi Maria", person: personFixture() }));

    expect(inputValue("Cognome / ragione sociale")).toBe("Rossi");
    expect(inputValue("Nome")).toBe("Maria");
    expect(screen.queryByLabelText("Ragione sociale")).toBeNull();
    expect(screen.queryByLabelText("Forma giuridica")).toBeNull();
    expect(screen.queryByLabelText("Partita IVA")).toBeNull();
    expect(screen.getAllByLabelText("Codice fiscale").map((input) => (input as HTMLInputElement).value)).toEqual([
      "RSSMRA80A41H501U",
      "",
    ]);
  });
});

describe("H05c manual upload drop zone", () => {
  test("drag enter and drag over activate the zone, cancel the default and stop propagation", async () => {
    await ready();
    enableEditing();
    fireEvent.click(screen.getByRole("button", { name: "Inserisci file" }));
    const zone = screen.getByRole("button", { name: "Trascina qui i file o clicca per selezionarli" });
    const bubbled = vi.fn();
    document.body.addEventListener("dragenter", bubbled);
    document.body.addEventListener("dragover", bubbled);
    document.body.addEventListener("dragleave", bubbled);
    const inactive = "border-gray-200 hover:bg-gray-100/60";
    const active = "border-[#1D4E35] bg-[#1D4E35]/5";

    expect(zone.className).toContain(inactive);
    expect(fireEvent.dragEnter(zone)).toBe(false);
    expect(zone.className).toContain(active);
    expect(zone.className).not.toContain(inactive);

    fireEvent.dragLeave(zone);
    expect(zone.className).toContain(inactive);

    expect(fireEvent.dragOver(zone)).toBe(false);
    expect(zone.className).toContain(active);
    expect(fireEvent.dragOver(zone)).toBe(false);
    expect(zone.className).toContain(active);
    expect(bubbled).not.toHaveBeenCalled();

    document.body.removeEventListener("dragenter", bubbled);
    document.body.removeEventListener("dragover", bubbled);
    document.body.removeEventListener("dragleave", bubbled);
  });
});

describe("H05c document row type select", () => {
  test("lists the document types in order, selects the current type and saves a change", async () => {
    await ready(subjectFixture({ documents: [documentFixture({ doc_type: "visura" })] }));
    const select = screen.getByDisplayValue("Visura") as HTMLSelectElement;

    expect(Array.from(select.options).map((option) => [option.value, option.textContent])).toEqual(documentTypeOptions);
    expect(select.value).toBe("visura");
    expect(select.disabled).toBe(true);

    enableEditing();
    expect(select.disabled).toBe(false);
    fireEvent.change(select, { target: { value: "contratto" } });
    await act(async () => {});
    expect(api.updateUtenzeDocument).toHaveBeenCalledWith(token, "document-h05c", { doc_type: "contratto" });
  });
});
