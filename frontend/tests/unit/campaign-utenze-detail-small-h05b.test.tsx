import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import UtenzeSubjectDetailPage from "@/app/utenze/[id]/page";
import type {
  AnagraficaCompany,
  AnagraficaDocument,
  AnagraficaPaymentNotice,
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
  updateUtenzeSubject: vi.fn<typeof import("@/lib/api").updateUtenzeSubject>(),
  sendPresenceHeartbeat: vi.fn<typeof import("@/lib/api").sendPresenceHeartbeat>(),
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "subject-h05b" }),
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
  updateUtenzeSubject: api.updateUtenzeSubject,
  sendPresenceHeartbeat: api.sendPresenceHeartbeat,
}));

const token = "h05b-token";
const timestamp = "2026-10-22T08:00:00Z";
const nasMessage = "H05b NAS pronto";
const activeChipClassName =
  "shrink-0 rounded-full border px-3 py-1.5 text-sm font-semibold transition border-[#1D4E35] bg-[#1D4E35] text-white shadow-sm";

function userFixture(): CurrentUser {
  return {
    id: 515,
    username: "h05b",
    email: "h05b@example.invalid",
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
    subject_id: "subject-h05b",
    ragione_sociale: "Azienda H05b",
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
    subject_id: "subject-h05b",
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
    id: "subject-h05b",
    subject_type: "company",
    status: "active",
    source_system: "campaign-h05b",
    source_external_id: null,
    source_name_raw: "Azienda H05b",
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
    id: "document-h05b",
    filename: "doc-h05b.pdf",
    relative_path: "doc-h05b.pdf",
    nas_path: "/archive/H/doc-h05b.pdf",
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

function noticeFixture(id: string, overrides: Partial<AnagraficaPaymentNotice> = {}): AnagraficaPaymentNotice {
  return {
    id,
    subject_id: "subject-h05b",
    source_system: "incass",
    source_notice_id: `notice-${id}`,
    source_internal_id: null,
    codice_fiscale: null,
    partita_iva: "12345678901",
    display_name: "Azienda H05b",
    anno: "2026",
    stato_code: null,
    stato_label: null,
    data_scadenza: null,
    data_pagamento: null,
    tipo_anagrafica: null,
    ultimo_invio: null,
    lista_id: null,
    lista_descrizione: null,
    indirizzo: null,
    cap: null,
    citta: null,
    provincia: null,
    importo_carico: "100,00",
    importo_sgravio: null,
    importo_riscosso: null,
    importo_residuo: "100,00",
    importo_riporto: null,
    importo_rateizzato: null,
    importo_annullato: null,
    payment_status: "unpaid",
    detail_url: null,
    detail_info_text: null,
    pdf_links: [],
    synced_at: null,
    created_at: null,
    updated_at: null,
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

function paymentCard(): HTMLElement {
  const card = screen.getByText("Stato pagamenti").parentElement;
  if (!(card instanceof HTMLElement)) throw new Error("Missing payment summary card");
  return card;
}

function deathFields() {
  return {
    checkbox: screen.getByRole("checkbox", { name: "Soggetto deceduto" }) as HTMLInputElement,
    date: screen.getByLabelText("Data decesso") as HTMLInputElement,
    place: screen.getByLabelText("Luogo decesso") as HTMLInputElement,
  };
}

function expectDeathFields(checked: boolean, date: string, place: string) {
  const fields = deathFields();
  expect(fields.checkbox.checked).toBe(checked);
  expect(fields.date.value).toBe(date);
  expect(fields.place.value).toBe(place);
  expect(fields.date.disabled).toBe(!checked);
  expect(fields.place.disabled).toBe(!checked);
}

beforeEach(() => {
  vi.resetAllMocks();
  window.history.replaceState(null, "", "/utenze/subject-h05b?embedded=1");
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

describe("H05b payment summary card style per status", () => {
  test.each([
    {
      name: "paid",
      notices: [noticeFixture("a", { payment_status: "paid", importo_residuo: "0,00" })],
      label: "Pagatore regolare",
      className: "rounded-xl border p-4 border-emerald-100 bg-emerald-50",
    },
    {
      name: "partial",
      notices: [noticeFixture("a", { payment_status: "partial", importo_riscosso: "40,00", importo_residuo: "60,00" })],
      label: "Pagamenti parziali",
      className: "rounded-xl border p-4 border-amber-100 bg-amber-50",
    },
    {
      name: "unpaid",
      notices: [noticeFixture("a")],
      label: "Non pagatore",
      className: "rounded-xl border p-4 border-rose-100 bg-rose-50",
    },
    {
      name: "no notices (unpaid status)",
      notices: [],
      label: "Nessun avviso",
      className: "rounded-xl border p-4 border-rose-100 bg-rose-50",
    },
  ])("$name renders the exact card className", async ({ notices, label, className }) => {
    api.getUtenzeSubjectPaymentNotices.mockResolvedValue(notices);
    await ready();
    const card = paymentCard();
    expect(card.tagName).toBe("DIV");
    expect(card.className).toBe(className);
    expect(within(card).getByText(label)).toBeVisible();
  });
});

describe("H05b manual death checkbox", () => {
  test("checking keeps the loaded death data, unchecking clears it, re-checking does not restore it", async () => {
    const person = personFixture();
    await ready(subjectFixture({ subject_type: "person", source_name_raw: "Rossi Maria", person, company: null }));
    enableEditing();
    expectDeathFields(false, "2020-01-02", "Oristano");

    fireEvent.click(deathFields().checkbox);
    expectDeathFields(true, "2020-01-02", "Oristano");

    fireEvent.click(deathFields().checkbox);
    expectDeathFields(false, "", "");

    fireEvent.click(deathFields().checkbox);
    expectDeathFields(true, "", "");
  });

  test("checking a living subject saves the kept death data with the deceased status", async () => {
    const person = personFixture();
    const subject = subjectFixture({ subject_type: "person", source_name_raw: "Rossi Maria", person, company: null });
    api.updateUtenzeSubject.mockResolvedValue(subject);
    await ready(subject);
    enableEditing();

    fireEvent.click(deathFields().checkbox);
    fireEvent.click(screen.getByRole("button", { name: "Salva scheda" }));
    expect(await screen.findByText("Scheda soggetto aggiornata.")).toBeVisible();

    const payload = api.updateUtenzeSubject.mock.calls[0]?.[2].person;
    expect(payload?.stato_anpr).toBe("deceased");
    expect(payload?.data_decesso).toBe("2020-01-02");
    expect(payload?.luogo_decesso_comune).toBe("Oristano");
  });

  test("unchecking a deceased subject clears the death data and saves no deceased status", async () => {
    const person = personFixture({ stato_anpr: "deceased" });
    const subject = subjectFixture({ subject_type: "person", source_name_raw: "Rossi Maria", person, company: null });
    api.updateUtenzeSubject.mockResolvedValue(subject);
    await ready(subject);
    expect(deathFields().checkbox.checked).toBe(true);
    expect(deathFields().checkbox.disabled).toBe(true);
    expect(deathFields().date.disabled).toBe(true);
    expect(deathFields().place.disabled).toBe(true);
    enableEditing();
    expectDeathFields(true, "2020-01-02", "Oristano");

    fireEvent.click(deathFields().checkbox);
    expectDeathFields(false, "", "");
    fireEvent.click(screen.getByRole("button", { name: "Salva scheda" }));
    expect(await screen.findByText("Scheda soggetto aggiornata.")).toBeVisible();

    const payload = api.updateUtenzeSubject.mock.calls[0]?.[2].person;
    expect(payload?.stato_anpr).toBeNull();
    expect(payload?.data_decesso).toBeNull();
    expect(payload?.luogo_decesso_comune).toBeNull();
  });
});

describe("H05b document category chips", () => {
  test("active and inactive chips render the exact className", async () => {
    await ready(
      subjectFixture({
        documents: [
          documentFixture({ id: "doc-urgent", filename: "urgent-h05b.pdf", smart_category: "urgent", smart_category_label: "Urgenti", smart_priority: 95 }),
          documentFixture({ id: "doc-medium", filename: "medium-h05b.pdf", smart_category: "medium", smart_category_label: "Medi", smart_priority: 55 }),
        ],
      }),
    );
    const all = screen.getByRole("button", { name: "Tutti 2" });
    const urgent = screen.getByRole("button", { name: "Urgenti 1" });
    const medium = screen.getByRole("button", { name: "Medi 1" });
    const inactiveBase = "shrink-0 rounded-full border px-3 py-1.5 text-sm font-semibold transition";

    expect(all.className).toBe(activeChipClassName);
    expect(urgent.className).toBe(`${inactiveBase} hover:border-[#1D4E35]/40 border-red-100 bg-red-50/45 text-red-800`);
    expect(medium.className).toBe(`${inactiveBase} hover:border-[#1D4E35]/40 border-blue-100 bg-blue-50/55 text-blue-800`);

    fireEvent.click(urgent);
    expect(screen.getByRole("button", { name: "Urgenti 1" }).className).toBe(activeChipClassName);
    expect(screen.getByRole("button", { name: "Medi 1" }).className).toBe(
      `${inactiveBase} hover:border-[#1D4E35]/40 border-blue-100 bg-blue-50/55 text-blue-800`,
    );
    expect(screen.getByRole("button", { name: "Tutti 2" }).className).toBe(
      `${inactiveBase} border-gray-200 bg-white text-gray-700 hover:border-[#1D4E35]/40 hover:text-[#1D4E35]`,
    );
  });
});
