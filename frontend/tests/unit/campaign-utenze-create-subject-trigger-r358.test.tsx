import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { UtenzeCreateSubjectTrigger } from "@/components/utenze/utenze-create-subject-trigger";
import type { AnprPreviewLookupResponse } from "@/types/api";

const api = vi.hoisted(() => ({
  createUtenzeSubject: vi.fn<typeof import("@/lib/api").createUtenzeSubject>(),
  previewLookupUtenzeAnprByCf: vi.fn<typeof import("@/lib/api").previewLookupUtenzeAnprByCf>(),
}));

vi.mock("@/lib/api", () => ({
  createUtenzeSubject: api.createUtenzeSubject,
  previewLookupUtenzeAnprByCf: api.previewLookupUtenzeAnprByCf,
}));

const token = "r358-token";
const validCf = "RSSMRA80A01H501U";

function anprFixture(overrides: Partial<AnprPreviewLookupResponse> = {}): AnprPreviewLookupResponse {
  return {
    success: true,
    anpr_id: "  ANPR-358  ",
    stato_anpr: "deceased",
    data_decesso: "2024-03-05T10:00:00Z",
    luogo_decesso_comune: "Oristano",
    calls_made: 2,
    message: "Soggetto trovato",
    ...overrides,
  };
}

function type(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

function comboboxes() {
  return screen.getAllByRole("combobox");
}

function openModal(name = "Crea nuovo utente") {
  fireEvent.click(screen.getByRole("button", { name }));
  return screen.getByRole("dialog", { name: "Nuovo utente" });
}

async function submitAndSettle() {
  fireEvent.click(screen.getByRole("button", { name: "Crea utente" }));
  await waitFor(() => expect(screen.queryByRole("button", { name: "Salvataggio..." })).not.toBeInTheDocument());
}

async function fetchAnprAndSettle() {
  fireEvent.click(screen.getByRole("button", { name: "Recupera dati" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Recupera dati" })).toBeInTheDocument());
}

function pressEscape(key = "Escape") {
  act(() => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key }));
  });
}

beforeEach(() => {
  api.createUtenzeSubject.mockResolvedValue({} as Awaited<ReturnType<typeof api.createUtenzeSubject>>);
  api.previewLookupUtenzeAnprByCf.mockResolvedValue(anprFixture());
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("R358 UtenzeCreateSubjectTrigger characterization", () => {
  test("renders the trigger variants and opens/closes the modal through every close control", () => {
    const { rerender } = render(<UtenzeCreateSubjectTrigger token={token} />);
    expect(screen.getByRole("button", { name: "Crea nuovo utente" })).toHaveAttribute("class", "btn-primary");

    rerender(<UtenzeCreateSubjectTrigger token={token} variant="secondary" buttonClassName="shrink-0" buttonContent={<span>Nuovo</span>} />);
    expect(screen.getByRole("button", { name: "Nuovo" })).toHaveAttribute("class", "btn-secondary shrink-0");

    for (const closeName of ["Chiudi finestra nuovo utente", "Chiudi", "Annulla"]) {
      const dialog = openModal("Nuovo");
      fireEvent.mouseDown(dialog);
      fireEvent.pointerDown(dialog);
      fireEvent.click(dialog);
      expect(screen.getByRole("dialog")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: closeName }));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    }

    openModal("Nuovo");
    expect(screen.getByText("Metadati scheda e collegamento archivio.")).toHaveClass("mt-1 text-xs text-gray-500");
    pressEscape("Enter");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    pressEscape();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    pressEscape();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  test("blocks submit without main data and keeps the derived identifiers visible", async () => {
    render(<UtenzeCreateSubjectTrigger token={token} />);
    openModal();
    await submitAndSettle();
    expect(
      screen.getByText("Compila i dati principali dell'utente (nome/cognome o ragione sociale e identificativi) prima del salvataggio."),
    ).toBeInTheDocument();
    expect(api.createUtenzeSubject).not.toHaveBeenCalled();

    type("Source name raw — override manuale", "  manual_name  ");
    await submitAndSettle();
    expect(api.createUtenzeSubject).not.toHaveBeenCalled();

    type("Cognome", " Àlvaro ");
    type("Nome", "Maria Luisa");
    expect(screen.getByLabelText("Lettera archivio (derivata)")).toHaveValue("A");
    expect(screen.getByLabelText("Source name raw (generato)")).toHaveValue("Alvaro_Maria_Luisa");
  });

  test("looks up ANPR and submits the full person payload", async () => {
    const onCreated = vi.fn();
    render(<UtenzeCreateSubjectTrigger token={token} onCreated={onCreated} />);
    openModal();

    expect(screen.getByRole("button", { name: "Recupera dati" })).toBeDisabled();
    expect(screen.getByText("L'id ANPR non è editabile: viene valorizzato solo dal recupero o lasciato vuoto.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox"));
    type("ID esterno sorgente (source_external_id)", "  EXT-1  ");
    type("Cognome", "Rossi");
    type("Nome", "Mario");
    type("Codice fiscale", "rssmra80a01h501u");
    expect(screen.getByLabelText("Codice fiscale")).toHaveValue(validCf);
    type("Data di nascita", "1980-01-01");
    type("Comune di nascita", "Roma");
    type("Indirizzo di residenza", "Via Roma 1");
    type("Comune di residenza", "Oristano");
    type("CAP", "09170");
    type("Email", "mario@example.invalid");
    type("Telefono", "0783");
    type("Note", "nota");
    type("Comune decesso / luogo", "Cagliari");

    await fetchAnprAndSettle();
    expect(api.previewLookupUtenzeAnprByCf).toHaveBeenCalledWith(token, validCf);
    expect(screen.getByText("Soggetto trovato · 2 chiamata/e PDND")).toBeInTheDocument();
    expect(screen.getByText("ANPR-358")).toBeInTheDocument();
    expect(comboboxes()[1]).toHaveValue("deceased");
    expect(screen.getByLabelText("Data decesso")).toHaveValue("2024-03-05");

    await submitAndSettle();
    expect(api.createUtenzeSubject).toHaveBeenCalledWith(token, {
      subject_type: "person",
      source_name_raw: `Rossi_Mario_${validCf}`,
      source_external_id: "EXT-1",
      nas_folder_letter: "R",
      requires_review: true,
      person: {
        cognome: "Rossi",
        nome: "Mario",
        codice_fiscale: validCf,
        data_nascita: "1980-01-01",
        comune_nascita: "Roma",
        indirizzo: "Via Roma 1",
        comune_residenza: "Oristano",
        cap: "09170",
        email: "mario@example.invalid",
        telefono: "0783",
        note: "nota",
        anpr_id: "ANPR-358",
        stato_anpr: "deceased",
        data_decesso: "2024-03-05",
        luogo_decesso_comune: "Cagliari",
      },
    });
    await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    openModal();
    expect(screen.getByLabelText("Cognome")).toHaveValue("");
    expect(screen.getByLabelText("Codice fiscale")).toHaveValue("");
  });

  test("handles sparse ANPR responses, lookup errors and CF edits", async () => {
    render(<UtenzeCreateSubjectTrigger token={token} />);
    openModal();
    type("Cognome", "Bianchi");
    type("Codice fiscale", validCf);

    api.previewLookupUtenzeAnprByCf.mockResolvedValueOnce(
      anprFixture({ anpr_id: "   ", stato_anpr: null, data_decesso: "2024-03", calls_made: 0, message: "Nessun dato" }),
    );
    await fetchAnprAndSettle();
    expect(screen.getByText("Nessun dato")).toBeInTheDocument();
    expect(comboboxes()[1]).toHaveValue("");
    expect(screen.getByLabelText("Data decesso")).toHaveValue("");

    api.previewLookupUtenzeAnprByCf.mockResolvedValueOnce(
      anprFixture({ anpr_id: null, data_decesso: null, calls_made: undefined as unknown as number, message: "Senza chiamate" }),
    );
    await fetchAnprAndSettle();
    expect(screen.getByText("Senza chiamate")).toBeInTheDocument();
    expect(comboboxes()[1]).toHaveValue("deceased");

    api.previewLookupUtenzeAnprByCf.mockResolvedValueOnce(anprFixture());
    await fetchAnprAndSettle();
    expect(screen.getByText("ANPR-358")).toBeInTheDocument();
    api.previewLookupUtenzeAnprByCf.mockRejectedValueOnce(new Error("ANPR non raggiungibile"));
    await fetchAnprAndSettle();
    expect(screen.getByText("ANPR non raggiungibile")).toBeInTheDocument();
    expect(screen.queryByText("ANPR-358")).not.toBeInTheDocument();

    api.previewLookupUtenzeAnprByCf.mockRejectedValueOnce("boom");
    await fetchAnprAndSettle();
    expect(screen.getByText("Errore interrogazione ANPR")).toBeInTheDocument();

    api.previewLookupUtenzeAnprByCf.mockResolvedValueOnce(anprFixture());
    await fetchAnprAndSettle();
    type("Codice fiscale", "rssmra80a01h501x");
    expect(screen.queryByText("ANPR-358")).not.toBeInTheDocument();
    expect(screen.queryByText("Soggetto trovato · 2 chiamata/e PDND")).not.toBeInTheDocument();

    fireEvent.change(comboboxes()[1], { target: { value: "alive" } });
    type("Data decesso", "2025-01-02");
    await submitAndSettle();
    expect(api.createUtenzeSubject).toHaveBeenCalledWith(token, expect.objectContaining({
      source_external_id: null,
      requires_review: false,
      person: expect.objectContaining({
        anpr_id: null,
        stato_anpr: "alive",
        data_decesso: "2025-01-02",
        data_nascita: null,
        luogo_decesso_comune: null,
      }),
    }));
  });

  test("switches to company, resets ANPR state and submits the company payload", async () => {
    render(<UtenzeCreateSubjectTrigger token={token} />);
    openModal();
    type("Codice fiscale", validCf);
    await fetchAnprAndSettle();
    expect(screen.getByText("ANPR-358")).toBeInTheDocument();

    fireEvent.change(comboboxes()[0], { target: { value: "person" } });
    expect(screen.getByText("ANPR-358")).toBeInTheDocument();
    fireEvent.change(comboboxes()[0], { target: { value: "company" } });
    expect(screen.queryByLabelText("Cognome")).not.toBeInTheDocument();
    type("Ragione sociale", "Ècole Srl");
    type("Partita IVA", "IT0123");
    type("Codice fiscale società", "cfsoc");
    expect(screen.getByLabelText("Codice fiscale società")).toHaveValue("CFSOC");
    type("Forma giuridica", "Srl");
    type("Sede legale (indirizzo)", "Via Sede 2");
    type("Comune sede", "Arborea");
    type("CAP", "09092");
    type("Email / PEC", "pec@example.invalid");
    type("Telefono", "070");
    type("Note", "nota società");

    fireEvent.change(comboboxes()[0], { target: { value: "person" } });
    await fetchAnprAndSettle();
    expect(screen.getByText("ANPR-358")).toBeInTheDocument();
    fireEvent.change(comboboxes()[0], { target: { value: "company" } });

    await submitAndSettle();
    expect(api.createUtenzeSubject).toHaveBeenCalledWith(token, {
      subject_type: "company",
      source_name_raw: "Ecole_Srl_IT0123",
      source_external_id: null,
      nas_folder_letter: "E",
      requires_review: false,
      company: {
        ragione_sociale: "Ècole Srl",
        partita_iva: "IT0123",
        codice_fiscale: "CFSOC",
        forma_giuridica: "Srl",
        sede_legale: "Via Sede 2",
        comune_sede: "Arborea",
        cap: "09092",
        email_pec: "pec@example.invalid",
        telefono: "070",
        note: "nota società",
      },
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  test("routes save errors to the duplicate-CF dialog or the inline error", async () => {
    render(<UtenzeCreateSubjectTrigger token={token} />);
    openModal();
    type("Cognome", "Verdi");

    api.createUtenzeSubject.mockRejectedValueOnce(new Error("Codice fiscale già registrato"));
    await submitAndSettle();
    expect(screen.getByText("Utente gia presente nel registro")).toBeInTheDocument();
    expect(screen.getByText("Codice fiscale già registrato")).toBeInTheDocument();
    pressEscape();
    expect(screen.queryByText("Utente gia presente nel registro")).not.toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    api.createUtenzeSubject.mockRejectedValueOnce(new Error("codice fiscale duplicato"));
    await submitAndSettle();
    fireEvent.click(screen.getByRole("button", { name: "Chiudi avviso duplicato" }));
    expect(screen.queryByText("codice fiscale duplicato")).not.toBeInTheDocument();

    api.createUtenzeSubject.mockRejectedValueOnce(new Error("codice fiscale non valido"));
    await submitAndSettle();
    fireEvent.click(screen.getAllByRole("button", { name: "Chiudi" })[1]);
    expect(screen.queryByText("codice fiscale non valido")).not.toBeInTheDocument();

    api.createUtenzeSubject.mockRejectedValueOnce(new Error("codice fiscale chiuso fuori"));
    await submitAndSettle();
    fireEvent.click(screen.getByRole("button", { name: "Chiudi finestra nuovo utente" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    pressEscape();
    expect(screen.queryByText("codice fiscale chiuso fuori")).not.toBeInTheDocument();
    openModal();

    api.createUtenzeSubject.mockRejectedValueOnce(new Error("Errore server"));
    await submitAndSettle();
    expect(screen.getByText("Errore server")).toBeInTheDocument();

    api.createUtenzeSubject.mockRejectedValueOnce("boom");
    await submitAndSettle();
    expect(screen.getByText("Errore creazione utente")).toBeInTheDocument();
    expect(screen.queryByText("Utente gia presente nel registro")).not.toBeInTheDocument();
  });
});
