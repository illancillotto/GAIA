import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import UtenzeSubjectDetailPage from "@/app/utenze/[id]/page";
import type { AnagraficaSubjectDetail } from "@/types/api";

// Comportamento a servizio attivo: la sospensione è coperta da sister-suspended-requests.test.tsx.
vi.mock("@/lib/sister-service", () => ({ SISTER_REQUESTS_SUSPENDED: false }));

const mocks = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn() },
  getStoredAccessToken: vi.fn(),
  getCurrentUser: vi.fn(),
  getMyPermissions: vi.fn(),
  getUtenzeSubject: vi.fn(),
  getUtenzeSubjectPaymentNotices: vi.fn(),
  getUtenzeSubjectNasImportStatus: vi.fn(),
  updateUtenzeSubject: vi.fn(),
  createElaborazioneRichiesta: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "subject-1" }),
  useRouter: () => mocks.router,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

vi.mock("@/lib/auth", () => ({
  getStoredAccessToken: mocks.getStoredAccessToken,
  clearStoredAccessToken: vi.fn(),
}));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getCurrentUser: mocks.getCurrentUser,
  getMyPermissions: mocks.getMyPermissions,
  getUtenzeSubject: mocks.getUtenzeSubject,
  getUtenzeSubjectPaymentNotices: mocks.getUtenzeSubjectPaymentNotices,
  getUtenzeSubjectNasImportStatus: mocks.getUtenzeSubjectNasImportStatus,
  updateUtenzeSubject: mocks.updateUtenzeSubject,
  createElaborazioneRichiesta: mocks.createElaborazioneRichiesta,
}));

vi.mock("@/components/layout/app-shell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));

vi.mock("@/components/layout/topbar", () => ({
  Topbar: () => <div data-testid="topbar" />,
}));

vi.mock("@/components/anagrafica/AnprStatusCard", () => ({
  AnprStatusCard: ({ subjectId }: { subjectId: string }) => <section data-testid="anpr">ANPR {subjectId}</section>,
}));

vi.mock("@/components/utenze/utenze-meter-readings-section", () => ({
  UtenzeMeterReadingsSection: ({ subjectId, token }: { subjectId: string; token: string }) => (
    <section data-testid="readings">{subjectId}:{token}</section>
  ),
}));

vi.mock("@/components/utenze/utenze-payment-notices-section", () => ({
  UtenzePaymentNoticesSection: ({ subjectId, token }: { subjectId: string; token: string }) => (
    <section data-testid="notices">{subjectId}:{token}</section>
  ),
}));

vi.mock("@/components/utenze/utenze-terreni-colture-section", () => ({
  UtenzeTerreniColtureSection: ({ subjectId, token }: { subjectId: string; token: string }) => (
    <section data-testid="land">{subjectId}:{token}</section>
  ),
}));

vi.mock("@/components/utenze/utenze-domande-irrigue-section", () => ({
  UtenzeDomandeIrrigueSection: ({ subjectId, token, utenzaId }: { subjectId: string; token: string; utenzaId: string | null }) => (
    <section data-testid="irrigation">{subjectId}:{token}:{utenzaId}</section>
  ),
}));

function subjectFixture(): AnagraficaSubjectDetail {
  return {
    id: "subject-1",
    subject_type: "person",
    status: "active",
    source_system: "campaign-fixture",
    source_external_id: null,
    source_name_raw: "Rossi Mario",
    nas_folder_path: null,
    nas_folder_letter: null,
    requires_review: false,
    imported_at: null,
    created_at: "2026-10-08T10:00:00Z",
    updated_at: "2026-10-08T10:00:00Z",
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
      comune_nascita: null,
      indirizzo: null,
      comune_residenza: null,
      cap: null,
      email: null,
      telefono: null,
      note: null,
      created_at: "2026-10-08T10:00:00Z",
      updated_at: "2026-10-08T10:00:00Z",
    },
    company: null,
    documents: [],
    audit_log: [],
    catasto_documents: [],
  };
}

function companyFixture(): AnagraficaSubjectDetail {
  const subject = subjectFixture();
  return {
    ...subject, subject_type: "company", person: null,
    company: {
      subject_id: subject.id, ragione_sociale: "Acme SRL", partita_iva: "12345678901",
      codice_fiscale: null, forma_giuridica: "SRL", sede_legale: null, comune_sede: null,
      cap: null, email_pec: null, telefono: null, note: null,
      created_at: subject.created_at, updated_at: subject.updated_at,
    },
  };
}

const personalFields = [
  ["Data nascita", "data_nascita", "1980-01-01"],
  ["Comune nascita", "comune_nascita", "Roma"],
  ["Indirizzo", "indirizzo", "Via Roma 7"],
  ["Comune residenza", "comune_residenza", "Latina"],
  ["CAP", "cap", "04100"],
  ["Email", "email", "persona@example.test"],
  ["Telefono", "telefono", "01234"],
  ["Note", "note", "  recapito da verificare  "],
] as const;

const companyFields = [
  ["Forma giuridica", "forma_giuridica", "SRL"],
  ["Codice fiscale", "codice_fiscale", "01234567890"],
  ["Sede legale", "sede_legale", "Via Verdi 3"],
  ["Comune sede", "comune_sede", "Latina"],
  ["CAP", "cap", "04100"],
  ["PEC / Email", "email_pec", "azienda@example.test"],
  ["Telefono", "telefono", "06555"],
  ["Note", "note", "  sede principale  "],
] as const;

function editOptionalFields(fields: readonly (readonly [string, string, string])[], action: "fill" | "clear") {
  const expectedFields: Record<string, string | null> = {};
  for (const [label, key, value] of fields) {
    const input = screen.getByLabelText(label);
    expect(input).toHaveValue(action === "clear" ? value : "");
    fireEvent.change(input, { target: { value: action === "clear" ? "" : value } });
    expectedFields[key] = action === "clear" ? null : value;
  }
  return expectedFields;
}

async function readyPage() {
  const view = render(<UtenzeSubjectDetailPage />);
  await screen.findByText("Rossi Mario");
  await screen.findByText("NAS senza cartella associata");
  return view;
}

async function enableEditing() {
  fireEvent.click(screen.getByRole("button", { name: "Modifica" }));
  expect(screen.getByText("Abilita modalità modifica")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Abilita modifica" }));
  expect(screen.getByText("Modalità modifica attiva")).toBeInTheDocument();
}

describe("campaign Utenze detail page characterization", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    window.history.replaceState(null, "", "/utenze/subject-1");
    mocks.getStoredAccessToken.mockReturnValue("campaign-token");
    mocks.getCurrentUser.mockResolvedValue({ enabled_modules: ["utenze"], role: "viewer" });
    mocks.getMyPermissions.mockResolvedValue({ granted_keys: [] });
    mocks.getUtenzeSubject.mockResolvedValue(subjectFixture());
    mocks.getUtenzeSubjectPaymentNotices.mockResolvedValue([]);
    mocks.getUtenzeSubjectNasImportStatus.mockResolvedValue({
      can_import_from_nas: false,
      missing_in_nas: true,
      matched_folder_path: null,
      matched_folder_name: null,
      total_files_in_nas: 0,
      pending_files_in_nas: 0,
      message: "NAS senza cartella associata",
    });
  });

  afterEach(() => cleanup());

  test("loads the authorized subject read-only and updates header identity", async () => {
    await readyPage();
    expect(mocks.getUtenzeSubject).toHaveBeenCalledWith("campaign-token", "subject-1");
    expect(mocks.getUtenzeSubjectPaymentNotices).toHaveBeenCalledWith("campaign-token", "subject-1");
    expect(screen.getByText(/^Scheda utenza completa del soggetto/)).toHaveTextContent("RSSMRA80A01H501U");
    expect(screen.getByText("Sola lettura")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Salva scheda" })).toBeDisabled();
    expect(screen.getByLabelText("Cognome / ragione sociale")).toHaveAttribute("readonly");
    expect(screen.getByTestId("anpr")).toHaveTextContent("subject-1");
  });

  test("shows subject loading until the outstanding API request completes", async () => {
    let resolveSubject!: (value: AnagraficaSubjectDetail) => void;
    mocks.getUtenzeSubject.mockReturnValue(new Promise<AnagraficaSubjectDetail>((resolve) => { resolveSubject = resolve; }));
    render(<UtenzeSubjectDetailPage />);
    expect(await screen.findByText("Caricamento scheda soggetto.")).toBeInTheDocument();
    await act(async () => resolveSubject(subjectFixture()));
    expect(await screen.findByText("Rossi Mario")).toBeInTheDocument();
  });

  test.each([
    [new Error("Soggetto non trovato"), "Soggetto non trovato"],
    ["opaque-failure", "Errore caricamento dettaglio soggetto"],
  ])("shows load error without edit controls", async (error, expectedMessage) => {
    mocks.getUtenzeSubject.mockRejectedValue(error);
    render(<UtenzeSubjectDetailPage />);
    expect(await screen.findByText("Dettaglio non disponibile")).toBeInTheDocument();
    expect(screen.getByText(expectedMessage)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Modifica" })).not.toBeInTheDocument();
  });

  test("anonymous users redirect without calling subject APIs", async () => {
    mocks.getStoredAccessToken.mockReturnValue(null);
    render(<UtenzeSubjectDetailPage />);
    await waitFor(() => expect(mocks.router.replace).toHaveBeenCalledWith("/login"));
    expect(mocks.getUtenzeSubject).not.toHaveBeenCalled();
  });

  test("module-denied users cannot load the subject", async () => {
    mocks.getCurrentUser.mockResolvedValue({ enabled_modules: [], role: "viewer" });
    render(<UtenzeSubjectDetailPage />);
    expect(await screen.findByText("Accesso non autorizzato")).toBeInTheDocument();
    expect(mocks.getUtenzeSubject).not.toHaveBeenCalled();
    expect(mocks.updateUtenzeSubject).not.toHaveBeenCalled();
  });

  test("editing requires confirmation and can be canceled or terminated", async () => {
    await readyPage();
    fireEvent.click(screen.getByRole("button", { name: "Modifica" }));
    fireEvent.click(screen.getByRole("button", { name: "Annulla" }));
    expect(screen.getByRole("button", { name: "Salva scheda" })).toBeDisabled();
    await enableEditing();
    expect(screen.getByLabelText("Cognome / ragione sociale")).not.toHaveAttribute("readonly");
    fireEvent.click(screen.getByRole("button", { name: "Termina modifica" }));
    expect(screen.getByRole("button", { name: "Salva scheda" })).toBeDisabled();
    expect(mocks.updateUtenzeSubject).not.toHaveBeenCalled();
  });

  test("saves edited person fields and returns to read-only on the refreshed subject", async () => {
    const updated = subjectFixture();
    updated.person!.cognome = "Bianchi";
    updated.person!.codice_fiscale = "BNCGMR80A01H501U";
    mocks.updateUtenzeSubject.mockResolvedValue(updated);
    await readyPage();
    await enableEditing();
    fireEvent.change(screen.getByLabelText("Cognome / ragione sociale"), { target: { value: "Bianchi" } });
    fireEvent.change(screen.getByLabelText("Codice fiscale"), { target: { value: updated.person!.codice_fiscale } });
    fireEvent.click(screen.getByRole("button", { name: "Salva scheda" }));
    await waitFor(() => expect(mocks.updateUtenzeSubject).toHaveBeenCalledWith(
      "campaign-token", "subject-1", expect.objectContaining({
        source_name_raw: "Rossi Mario", requires_review: false, status: "active",
        person: expect.objectContaining({ cognome: "Bianchi", nome: "Mario", codice_fiscale: "BNCGMR80A01H501U", email: null, stato_anpr: null, data_decesso: null }),
      }),
    ));
    expect(await screen.findByText("Scheda soggetto aggiornata.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Salva scheda" })).toBeDisabled();
    expect(screen.getByText("Bianchi Mario")).toBeInTheDocument();
  });

  test.each([
    [new Error("Salvataggio rifiutato"), "Salvataggio rifiutato"],
    [null, "Errore salvataggio soggetto"],
  ])("retains editing and reports failed saves", async (error, expectedMessage) => {
    mocks.updateUtenzeSubject.mockRejectedValue(error);
    await readyPage();
    await enableEditing();
    fireEvent.click(screen.getByRole("button", { name: "Salva scheda" }));
    expect(await screen.findByText(expectedMessage)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Salva scheda" })).not.toBeDisabled();
    expect(screen.queryByText("Scheda soggetto aggiornata.")).not.toBeInTheDocument();
  });

  test.each(["fill", "clear"] as const)("person form and API payload when editing optional fields (%s)", async (action) => {
    const subject = subjectFixture();
    for (const [, key, value] of personalFields) {
      subject.person![key] = action === "clear" ? value : null;
    }
    mocks.getUtenzeSubject.mockResolvedValue(subject);
    mocks.updateUtenzeSubject.mockResolvedValue(subject);
    await readyPage();
    await enableEditing();
    const expectedFields = editOptionalFields(personalFields, action);
    fireEvent.click(screen.getByRole("button", { name: "Salva scheda" }));
    await screen.findByText("Scheda soggetto aggiornata.");
    expect(mocks.updateUtenzeSubject).toHaveBeenCalledWith("campaign-token", subject.id, {
      source_name_raw: subject.source_name_raw, status: "active", requires_review: false,
      person: {
        cognome: "Rossi", nome: "Mario", codice_fiscale: "RSSMRA80A01H501U", ...expectedFields,
        stato_anpr: null, data_decesso: null, luogo_decesso_comune: null,
      },
    });
  });

  test.each(["fill", "clear"] as const)("company form and API payload when editing optional fields (%s)", async (action) => {
    const subject = companyFixture();
    for (const [, key, value] of companyFields) {
      subject.company![key] = action === "clear" ? value : null;
    }
    mocks.getUtenzeSubject.mockResolvedValue(subject);
    mocks.updateUtenzeSubject.mockResolvedValue(subject);
    render(<UtenzeSubjectDetailPage />);
    await screen.findByText("Acme SRL");
    await enableEditing();
    const expectedFields = editOptionalFields(companyFields, action);
    fireEvent.click(screen.getByRole("button", { name: "Salva scheda" }));
    await screen.findByText("Scheda soggetto aggiornata.");
    expect(mocks.updateUtenzeSubject).toHaveBeenCalledWith("campaign-token", subject.id, {
      source_name_raw: subject.source_name_raw, status: "active", requires_review: false,
      company: { ragione_sociale: "Acme SRL", partita_iva: "12345678901", ...expectedFields },
    });
  });

  test("saves only common fields for an unclassified subject imported for review", async () => {
    const subject = {
      ...subjectFixture(), subject_type: "unknown", person: null,
      source_name_raw: "Posizione da verificare", requires_review: true,
    };
    mocks.getUtenzeSubject.mockResolvedValue(subject);
    const updated = { ...subject, source_name_raw: "Posizione verificata", status: "inactive", requires_review: false };
    mocks.updateUtenzeSubject.mockResolvedValue(updated);
    render(<UtenzeSubjectDetailPage />);
    await screen.findByText("Posizione da verificare");
    await enableEditing();
    fireEvent.change(screen.getByLabelText("Source name raw"), { target: { value: updated.source_name_raw } });
    fireEvent.change(screen.getByLabelText("Stato"), { target: { value: "inactive" } });
    fireEvent.click(screen.getByLabelText("Richiede revisione"));
    fireEvent.click(screen.getByRole("button", { name: "Salva scheda" }));
    await screen.findByText("Posizione verificata");
    expect(mocks.updateUtenzeSubject).toHaveBeenCalledWith("campaign-token", subject.id, {
      source_name_raw: "Posizione verificata", status: "inactive", requires_review: false,
    });
  });

  test.each([
    ["2026-01-12", null],
    [null, "Roma"],
  ])("preserves partial death details when marking a person deceased (%s, %s)", async (date, place) => {
    const subject = subjectFixture();
    Object.assign(subject.person!, { stato_anpr: "alive", data_decesso: date, luogo_decesso_comune: place });
    mocks.getUtenzeSubject.mockResolvedValue(subject);
    mocks.updateUtenzeSubject.mockResolvedValue(subject);
    await readyPage();
    await enableEditing();
    fireEvent.click(screen.getByLabelText("Soggetto deceduto"));
    expect(screen.getByLabelText("Data decesso")).toHaveValue(date ?? "");
    expect(screen.getByLabelText("Luogo decesso")).toHaveValue(place ?? "");
    fireEvent.click(screen.getByRole("button", { name: "Salva scheda" }));
    await screen.findByText("Scheda soggetto aggiornata.");
    expect(mocks.updateUtenzeSubject).toHaveBeenCalledWith("campaign-token", subject.id, expect.objectContaining({
      person: expect.objectContaining({ stato_anpr: "deceased", data_decesso: date, luogo_decesso_comune: place }),
    }));
  });

  test.each(["mark", "unmark", "alive", "missing details"] as const)(
    "saves death details only for a deceased person (%s)", async (scenario) => {
      const subject = subjectFixture();
      const date = "2026-01-12";
      const place = "Roma";
      subject.person!.stato_anpr = scenario === "unmark" ? "deceased" : "alive";
      if (scenario === "unmark" || scenario === "alive") {
        subject.person!.data_decesso = date;
        subject.person!.luogo_decesso_comune = place;
      }
      mocks.getUtenzeSubject.mockResolvedValue(subject);
      mocks.updateUtenzeSubject.mockResolvedValue(subject);
      await readyPage();
      await enableEditing();
      const checkbox = screen.getByLabelText("Soggetto deceduto");
      const dateInput = screen.getByLabelText("Data decesso");
      const placeInput = screen.getByLabelText("Luogo decesso");
      expect(checkbox).toHaveProperty("checked", scenario === "unmark");
      if (scenario !== "alive") fireEvent.click(checkbox);
      if (scenario === "mark") {
        fireEvent.change(dateInput, { target: { value: date } });
        fireEvent.change(placeInput, { target: { value: place } });
      }
      const deceased = scenario === "mark" || scenario === "missing details";
      expect(dateInput).toHaveProperty("disabled", !deceased);
      expect(placeInput).toHaveProperty("disabled", !deceased);
      expect(dateInput).toHaveValue(scenario === "mark" || scenario === "alive" ? date : "");
      expect(placeInput).toHaveValue(scenario === "mark" || scenario === "alive" ? place : "");
      fireEvent.click(screen.getByRole("button", { name: "Salva scheda" }));
      await screen.findByText("Scheda soggetto aggiornata.");
      expect(mocks.updateUtenzeSubject).toHaveBeenCalledWith("campaign-token", subject.id, expect.objectContaining({
        person: expect.objectContaining({
          stato_anpr: deceased ? "deceased" : null,
          data_decesso: scenario === "mark" ? date : null,
          luogo_decesso_comune: scenario === "mark" ? place : null,
        }),
      }));
    },
  );

  test.each([
    ["Letture contatori", "readings"],
    ["Avvisi di pagamento", "notices"],
    ["Terreni e colture", "land"],
    ["Domande irrigue", "irrigation"],
  ])("switches to %s and delegates identity/token without editing", async (label, testId) => {
    window.history.replaceState(null, "", "/utenze/subject-1?utenza_id=utenza-7");
    await readyPage();
    fireEvent.click(screen.getByRole("button", { name: label }));
    expect(screen.getByTestId(testId)).toHaveTextContent("subject-1:campaign-token");
    if (testId === "irrigation") expect(screen.getByTestId(testId)).toHaveTextContent("utenza-7");
    expect(screen.queryByRole("button", { name: "Salva scheda" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Scheda soggetto" }));
    expect(screen.getByRole("button", { name: "Salva scheda" })).toBeDisabled();
  });

  test("navigates back to the subjects list", async () => {
    await readyPage();
    fireEvent.click(screen.getByRole("button", { name: "Torna alla lista" }));
    expect(mocks.router.push).toHaveBeenCalledWith("/utenze/import#utenze-soggetti");
  });

  test("embedded mode omits back navigation", async () => {
    window.history.replaceState(null, "", "/utenze/subject-1?embedded=1");
    await readyPage();
    expect(screen.queryByRole("button", { name: "Torna alla lista" })).not.toBeInTheDocument();
    expect(screen.queryByTestId("topbar")).not.toBeInTheDocument();
  });

  test("a missing NAS status uses the error fallback without hiding the subject", async () => {
    mocks.getUtenzeSubjectNasImportStatus.mockRejectedValue(new Error("NAS irraggiungibile"));
    render(<UtenzeSubjectDetailPage />);
    expect(await screen.findByText("NAS irraggiungibile")).toBeInTheDocument();
    expect(screen.getByText("Rossi Mario")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Modifica" })).toBeInTheDocument();
  });

  test("company details use business identity and omit ANPR", async () => {
    const company = companyFixture();
    mocks.getUtenzeSubject.mockResolvedValue(company);
    render(<UtenzeSubjectDetailPage />);
    expect(await screen.findByText("Acme SRL")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText("Ragione sociale")).toHaveValue("Acme SRL"));
    expect(screen.getByText(/^Scheda utenza completa del soggetto/)).toHaveTextContent("12345678901");
    expect(screen.queryByTestId("anpr")).not.toBeInTheDocument();
  });

  test("merged subjects do not expose ANPR actions", async () => {
    const merged = subjectFixture();
    merged.source_name_raw = "Rossi Mario [MERGED->subject-2]";
    mocks.getUtenzeSubject.mockResolvedValue(merged);
    await readyPage();
    expect(screen.queryByTestId("anpr")).not.toBeInTheDocument();
  });

  test.each([
    [new Error("403 Module access denied"), false],
    [new Error("Service unavailable"), true],
    ["raw service failure", true],
  ])("payment failure does not prevent loading and distinguishes permission errors", async (error, visible) => {
    mocks.getUtenzeSubjectPaymentNotices.mockRejectedValue(error);
    await readyPage();
    await waitFor(() => {
      if (visible) expect(screen.getByText("Avvisi non disponibili")).toBeInTheDocument();
      else expect(screen.queryByText("Avvisi non disponibili")).not.toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: "Modifica" })).toBeInTheDocument();
  });
  test.each([false, true])("opens audit and archive metadata with populated data = %s", async (populated) => {
    const subject = subjectFixture();
    if (populated) {
      subject.audit_log = [{
        id: "event-1", subject_id: subject.id, changed_by_user_id: 7, action: "aggiornamento",
        diff_json: { status: "active" }, changed_at: subject.updated_at,
      }];
      Object.assign(subject, { nas_folder_path: "/archivio/Rossi", nas_folder_letter: "R", source_external_id: "arch-17", requires_review: true });
    }
    mocks.getUtenzeSubject.mockResolvedValue(subject);
    await readyPage();
    const audit = within(screen.getByText("Audit log").closest("article")!);
    fireEvent.click(audit.getByRole("button", { name: "Espandi" }));
    expect(audit.getByText(populated ? "aggiornamento" : "Nessun evento registrato.")).toBeVisible();
    if (populated) expect(audit.getByText(/"status": "active"/)).toBeVisible();
    fireEvent.click(audit.getByRole("button", { name: "Riduci" }));
    const metadata = within(screen.getByText("Metadati archivio").closest("article")!);
    fireEvent.click(metadata.getByRole("button", { name: "Espandi" }));
    for (const [label, value] of [
      ["Lettera archivio", "R"], ["Percorso NAS", "/archivio/Rossi"], ["ID esterno sorgente", "arch-17"],
    ]) {
      expect(metadata.getByText(label).nextElementSibling).toHaveTextContent(populated ? value : "—");
    }
    expect(metadata.getByText("Richiede revisione").nextElementSibling).toHaveTextContent(populated ? "Si" : "No");
    fireEvent.click(metadata.getByRole("button", { name: "Riduci" }));
    expect(metadata.queryByText("Lettera archivio")).toBeNull();
  });

  test.each([
    ["paid", "0,00", "Pagatore regolare", "bg-emerald-50"],
    ["partial", "33,25", "Pagamenti parziali", "bg-amber-50"],
  ])("shows the %s payment balance", async (payment_status, importo_residuo, label, color) => {
    mocks.getUtenzeSubjectPaymentNotices.mockResolvedValue([{ payment_status, importo_residuo }]);
    await readyPage();
    expect(screen.getByText(label).parentElement).toHaveClass(color);
    expect(screen.getByText(/1 avvisi · residuo/)).toHaveTextContent(importo_residuo);
  });

  test.each(["person", "company"] as const)("requests a visura with the available %s identifier", async (kind) => {
    const subject = kind === "person" ? subjectFixture() : companyFixture();
    if (subject.person) Object.assign(subject.person, { cognome: "", nome: "", codice_fiscale: " abc " });
    if (subject.company) {
      Object.assign(subject.company, { ragione_sociale: "", partita_iva: "", codice_fiscale: " abc " });
      window.history.replaceState(null, "", "/utenze/subject-1?embedded=1");
    }
    mocks.getUtenzeSubject.mockResolvedValue(subject);
    mocks.createElaborazioneRichiesta.mockResolvedValue({ id: "batch-7", name: "Verifica" });
    render(<UtenzeSubjectDetailPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Richiedi visura" }));
    expect(await screen.findByText("Richiesta visura avviata sul batch Verifica.")).toBeVisible();
    expect(mocks.createElaborazioneRichiesta).toHaveBeenCalledWith("campaign-token", {
      search_mode: "soggetto", tipo_visura: "Sintetica", subject_kind: kind === "person" ? "PF" : "PNF",
      subject_id: "ABC", request_type: "ATTUALITA", intestazione: subject.source_name_raw,
    });
    if (kind === "company") {
      expect(screen.getByRole("button", { name: "Apri batch" })).toBeVisible();
      expect(mocks.router.push).not.toHaveBeenCalled();
    } else expect(mocks.router.push).toHaveBeenCalledWith("/elaborazioni/batches/batch-7");
  });

  test("uses company VAT for the visura and the tax code for the breadcrumb", async () => {
    const subject = companyFixture();
    Object.assign(subject.company!, { partita_iva: " 12345678901 ", codice_fiscale: " abc ", ragione_sociale: " Acme SRL " });
    mocks.getUtenzeSubject.mockResolvedValue(subject);
    mocks.createElaborazioneRichiesta.mockResolvedValue({ id: "batch-7", name: "Verifica" });
    render(<UtenzeSubjectDetailPage />);
    expect(await screen.findByText("Partita IVA: 12345678901")).toBeVisible();
    expect(screen.getByText(/^Scheda utenza completa del soggetto/)).toHaveTextContent("ABC");
    fireEvent.click(screen.getByRole("button", { name: "Richiedi visura" }));
    expect(mocks.createElaborazioneRichiesta).toHaveBeenCalledWith("campaign-token", expect.objectContaining({
      subject_kind: "PNF", subject_id: "12345678901", intestazione: "Acme SRL",
    }));
  });

  test("keeps a mixed subject ineligible for visura when the personal tax code is blank", async () => {
    const subject = subjectFixture();
    subject.person!.codice_fiscale = " ";
    subject.company = companyFixture().company;
    mocks.getUtenzeSubject.mockResolvedValue(subject);
    render(<UtenzeSubjectDetailPage />);
    expect(await screen.findByRole("button", { name: "Richiedi visura" })).toBeDisabled();
    expect(screen.getByText(/^Scheda utenza completa del soggetto/)).toHaveTextContent("12345678901");
    expect(mocks.createElaborazioneRichiesta).not.toHaveBeenCalled();
  });

  test.each(["person", "company"] as const)("disables the request for a %s without an identifier", async (kind) => {
    const subject = kind === "person" ? subjectFixture() : companyFixture();
    if (subject.person) subject.person.codice_fiscale = " ";
    if (subject.company) subject.company.partita_iva = "";
    mocks.getUtenzeSubject.mockResolvedValue(subject);
    render(<UtenzeSubjectDetailPage />);
    expect(await screen.findByRole("button", { name: "Richiedi visura" })).toBeDisabled();
    expect(screen.getByText("Codice fiscale o partita IVA mancanti")).toBeVisible();
  });

  test.each([[new Error("Servizio occupato"), "Servizio occupato"], [null, "Errore avvio visura per soggetto"]])(
    "allows retry after a failed visura request", async (error, message) => {
      mocks.createElaborazioneRichiesta.mockRejectedValue(error);
      await readyPage();
      fireEvent.click(screen.getByRole("button", { name: "Richiedi visura" }));
      expect(await screen.findByText(String(message))).toBeVisible();
      expect(screen.getByRole("button", { name: "Richiedi visura" })).toBeEnabled();
      expect(mocks.router.push).not.toHaveBeenCalled();
    },
  );

});
