import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { ContactDialog, type ContactView } from "@/components/riordino/surveys/contact-dialog";
import { DeclarationsTab } from "@/components/riordino/surveys/declarations-tab";
import type { SurveyDeclaration } from "@/types/riordino-survey";
import { mockSurveyServer, parcel, person, personDetail, survey } from "./riordino-surveys-fixtures";

const mocks = vi.hoisted(() => ({ server: {} as Record<string, ReturnType<typeof vi.fn>> }));
vi.mock("@/lib/riordino-survey-api", () => Object.fromEntries(["readSurvey", "sendSurvey", "uploadSurveyFile", "readSurveyFile", "downloadSurveyFile", "openSurveyPdf"].map((key) => [key, (...args: unknown[]) => mocks.server[key](...args)])));
vi.mock("@/lib/use-session-bootstrap", () => ({ useSessionBootstrap: vi.fn() }));

const PATH = "/s1/contacts/c1";
const DECLARATION: SurveyDeclaration = {
  id: "d1", contact_id: "c1", parcels_text: "Maglia 1", provenance: "Acquisto", possession_over_20_years: true, authorizes_merge: false,
  place: null, signed_on: null, official_name: null, has_signed_pdf: false, signed_filename: null, updated_at: "x",
};
const onChanged = vi.fn();
const onClose = vi.fn();
const button = (name: string) => screen.getByRole("button", { name });

function open(contact: unknown, { view = "dichiarazione" as ContactView, canManage = true, opened = survey() } = {}) {
  mocks.server = mockSurveyServer(contact === undefined ? {} : { [PATH]: contact });
  return render(<ContactDialog access={{ token: "t", canManage }} survey={opened} contactId="c1" initialView={view} onChanged={onChanged} onClose={onClose} />);
}

describe("declaration at the desk", () => {
  beforeEach(() => { window.localStorage.clear(); onChanged.mockReset(); onClose.mockReset(); });

  test("starts from the parcels and prints what was just saved", async () => {
    open(personDetail());
    const provenance = await screen.findByLabelText("Provenienza del terreno");
    expect(screen.getByLabelText(/Identificativo/)).toHaveValue("Uras sez. A foglio 9 part. 120 sub 1 rif. 23/0000 maglia 100 lotto 3\nUras foglio 9 part. 120");
    expect(screen.getByLabelText("Luogo")).toHaveValue("Marrubiu");
    expect(screen.getByLabelText<HTMLInputElement>("Data").value).toMatch(/^\d{4}-\d\d-\d\d$/);
    expect(screen.getByText(/Prima salva e stampa/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Identificativo/), { target: { value: "Lotto 3" } });
    fireEvent.change(provenance, { target: { value: "Eredità" } });
    fireEvent.click(screen.getByRole("checkbox", { name: /20 anni/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Autorizza/ }));
    fireEvent.change(screen.getByLabelText("Luogo"), { target: { value: "Uras" } });
    fireEvent.change(screen.getByLabelText("Data"), { target: { value: "2026-12-18" } });
    fireEvent.change(screen.getByLabelText("Funzionario incaricato"), { target: { value: "Incaricato Prova" } });
    fireEvent.click(button("Salva e stampa modulo"));
    await waitFor(() => expect(mocks.server.readSurveyFile).toHaveBeenCalledWith("t", `${PATH}/declaration.pdf`));
    expect(mocks.server.sendSurvey).toHaveBeenCalledWith("t", "PUT", `${PATH}/declaration`, {
      parcels_text: "Lotto 3", provenance: "Eredità", possession_over_20_years: true, authorizes_merge: true, place: "Uras", signed_on: "2026-12-18", official_name: "Incaricato Prova",
    });
    expect(onChanged).toHaveBeenCalled();
    fireEvent.click(button("Chiudi"));
    expect(onClose).toHaveBeenCalledOnce();
  });

  test("remembers the official and accepts a survey without a place", async () => {
    window.localStorage.setItem("gaia.riordino.funzionario", "Incaricato Prova");
    const base = survey();
    open(personDetail({ parcels: [] }), { opened: { ...base, declaration_config: { ...base.declaration_config, default_place: "" } } });
    expect(await screen.findByLabelText("Funzionario incaricato")).toHaveValue("Incaricato Prova");
    expect(screen.getByLabelText("Luogo")).toHaveValue("");
    expect(screen.getByText("Nessuna particella nel distretto.")).toBeInTheDocument();
  });

  test("saving keeps the form and a cleared date travels as missing", async () => {
    open(personDetail({ declaration: DECLARATION, declaration_status: "draft" }));
    fireEvent.change(await screen.findByLabelText("Data"), { target: { value: "2026-12-18" } });
    fireEvent.change(screen.getByLabelText("Data"), { target: { value: "" } });
    fireEvent.click(within(screen.getByLabelText("Data").closest("fieldset")!.parentElement!).getByRole("button", { name: "Salva" }));
    expect(await screen.findByText("Modulo salvato.")).toBeInTheDocument();
    expect(mocks.server.sendSurvey.mock.lastCall![3]).toMatchObject({ signed_on: null, provenance: "Acquisto" });
  });

  test("uploads the signed copy, refusing a file too big", async () => {
    open(personDetail({ declaration: DECLARATION }));
    const input = await screen.findByLabelText("Carica copia firmata");
    fireEvent.change(input, { target: { files: [] } });
    const big = new File(["a"], "a.pdf");
    Object.defineProperty(big, "size", { value: 16 * 1024 * 1024 });
    fireEvent.change(input, { target: { files: [big] } });
    expect(await screen.findByText(/supera 15 MB/)).toBeInTheDocument();
    const file = new File(["a"], "a.pdf");
    fireEvent.change(input, { target: { files: [file] } });
    expect(await screen.findByText("Copia firmata caricata.")).toBeInTheDocument();
    expect(mocks.server.uploadSurveyFile).toHaveBeenCalledExactlyOnceWith("t", `${PATH}/declaration/signed`, file);
    fireEvent.click(button("Chiudi"));
    expect(onClose).toHaveBeenCalledOnce();
  });

  test("a reader prints and opens the signed copy only", async () => {
    open(personDetail({ declaration: { ...DECLARATION, has_signed_pdf: true }, declaration_status: "signed" }), { canManage: false });
    fireEvent.click(await screen.findByRole("button", { name: "Stampa modulo" }));
    await waitFor(() => expect(mocks.server.readSurveyFile).toHaveBeenCalledWith("t", `${PATH}/declaration.pdf`));
    expect(mocks.server.sendSurvey).not.toHaveBeenCalled();
    fireEvent.click(button("Vedi copia firmata"));
    await waitFor(() => expect(mocks.server.readSurveyFile).toHaveBeenLastCalledWith("t", `${PATH}/declaration/signed`));
    expect(screen.queryByRole("button", { name: "Salva" })).toBeNull();
    expect(screen.queryByLabelText(/copia firmata/)).toBeNull();
    expect(screen.getByLabelText("Cognome")).toBeDisabled();
  });

  test("a signed copy can be replaced; without a form a reader has nothing to print", async () => {
    const { unmount } = open(personDetail({ declaration: { ...DECLARATION, has_signed_pdf: true, signed_filename: "firma.pdf" } }));
    expect(await screen.findByLabelText("Sostituisci copia firmata")).toBeInTheDocument();
    expect(screen.getByText("Copia firmata: firma.pdf")).toBeInTheDocument();
    unmount();
    open(personDetail(), { canManage: false });
    await screen.findByLabelText("Luogo");
    expect(screen.queryByRole("button", { name: "Stampa modulo" })).toBeNull();
  });

  test("corrects the data, sending the tax code only when it changes", async () => {
    open(personDetail({ kind: "PG", display_name: "PROVA SRL", parcels: [parcel()] }), { view: "dati" });
    expect(await screen.findByLabelText("Denominazione")).toHaveValue("PROVA SRL");
    fireEvent.change(screen.getByLabelText("Telefono"), { target: { value: "000" } });
    fireEvent.click(button("Chiudi"));
    expect(screen.getByRole("alert")).toHaveTextContent("Modifiche non salvate");
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.submit(screen.getByRole("form"));
    expect(await screen.findByText("Dati salvati.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(mocks.server.sendSurvey.mock.lastCall![3]).toMatchObject({ phone: "000", company_name: "PROVA SRL" });
    expect(mocks.server.sendSurvey.mock.lastCall![3]).not.toHaveProperty("tax_code");
    fireEvent.change(screen.getByLabelText("Codice fiscale"), { target: { value: "00000000000" } });
    fireEvent.submit(screen.getByRole("form"));
    await waitFor(() => expect(mocks.server.sendSurvey.mock.lastCall![3]).toMatchObject({ tax_code: "00000000000" }));
    fireEvent.change(screen.getByLabelText("Telefono"), { target: { value: "1" } });
    fireEvent.click(button("Chiudi"));
    fireEvent.click(button("Chiudi"));
    expect(onClose).toHaveBeenCalledOnce();
  });

  test("shows the parcels and the letter of the person, loading and errors", async () => {
    const { unmount } = open(personDetail());
    fireEvent.click(screen.getByRole("tab", { name: "Particelle" }));
    const table = await screen.findByRole("table", { name: "Particelle" });
    expect(within(table).getByText("Uras sez. A")).toBeVisible();
    expect(within(table).getByText("5400 mq")).toBeInTheDocument();
    fireEvent.click(button("Vedi la lettera"));
    await waitFor(() => expect(mocks.server.readSurveyFile).toHaveBeenCalledWith("t", "/s1/letter.pdf?contact_id=c1"));
    unmount();
    const waiting = open(undefined);
    expect(screen.getByRole("status")).toHaveTextContent("Caricamento persona");
    waiting.unmount();
    open(new Error("Persona non trovata"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Persona non trovata");
  });
});

describe("declarations tab", () => {
  function tab(canManage: boolean) {
    const items = [person(), person({ id: "c2", display_name: "PROVA ELENA", declaration_status: "draft" })];
    mocks.server = mockSurveyServer({ "/s1/contacts": { items, total: 2 }, [PATH]: personDetail() });
    return render(<DeclarationsTab access={{ token: "t", canManage }} survey={survey()} revision={0} onChanged={onChanged} />);
  }

  test("opens the form of a person and keeps the common texts", async () => {
    tab(true);
    expect(await screen.findByRole("button", { name: "Apri PROVA ELENA" })).toBeInTheDocument();
    fireEvent.click(button("Compila ESEMPIO ANNA"));
    expect(await screen.findByLabelText("Provenienza del terreno")).toBeVisible();
    fireEvent.click(button("Chiudi"));
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.change(screen.getByLabelText("Luogo proposto"), { target: { value: "Uras" } });
    fireEvent.click(screen.getByText("Salva testi"));
    expect(await screen.findByText("Testi salvati.")).toBeInTheDocument();
    expect(mocks.server.sendSurvey).toHaveBeenCalledWith("t", "PATCH", "/s1", { declaration_config: { ...survey().declaration_config, default_place: "Uras" } });
  });

  test("a reader only opens", async () => {
    tab(false);
    expect(await screen.findByRole("button", { name: "Apri ESEMPIO ANNA" })).toBeInTheDocument();
    expect(screen.queryByText("Salva testi")).toBeNull();
  });
});
