import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { LetterTableEditor } from "@/components/riordino/surveys/letter-table";
import { LetterTab } from "@/components/riordino/surveys/letter-tab";
import { jobLabel, letterCounts, letterStatus } from "@/components/riordino/surveys/poste-labels";
import type { SurveyDetail } from "@/types/riordino-survey";
import type { PosteDispatchLotDetail } from "@/types/ruolo-poste-dispatch";
import { ACCOUNT, letter, lot, mockSurveyServer, person, survey } from "./riordino-surveys-fixtures";

const mocks = vi.hoisted(() => ({ server: {} as Record<string, ReturnType<typeof vi.fn>> }));
vi.mock("@/lib/riordino-survey-api", () => Object.fromEntries(["readSurvey", "sendSurvey", "uploadSurveyFile", "readSurveyFile", "downloadSurveyFile", "openSurveyPdf"].map((key) => [key, (...args: unknown[]) => mocks.server[key](...args)])));
vi.mock("@/lib/use-session-bootstrap", () => ({ useSessionBootstrap: vi.fn() }));

const LOTS = "/s1/poste/lots";
const ITEM = `${LOTS}/l1/items/i1`;
const onChanged = vi.fn();
const button = (name: string | RegExp) => screen.getByRole("button", { name });

type Options = { canManage?: boolean; opened?: SurveyDetail; lots?: PosteDispatchLotDetail[]; answers?: Record<string, unknown> };
function show({ canManage = true, opened = survey(), lots = [], answers = {} }: Options = {}) {
  mocks.server = mockSurveyServer({
    "/s1/contacts": { items: [person()], total: 1 }, "/s1/poste/accounts": [ACCOUNT], [LOTS]: { items: lots, total: lots.length, page: 1, page_size: 50 },
    ...Object.fromEntries(lots.map((item) => [`${LOTS}/${item.id}`, item])), ...answers,
  });
  mocks.server.sendSurvey.mockResolvedValue({});
  return render(<LetterTab access={{ token: "t", canManage }} survey={opened} revision={0} onChanged={onChanged} />);
}
async function openLot(detail: PosteDispatchLotDetail, options: Options = {}) {
  const view = show({ ...options, lots: [detail] });
  fireEvent.click(await screen.findByRole("button", { name: /Lettere 1\/1/ }));
  await screen.findByRole("region", { name: "Lettere 1/1" });
  return view;
}

describe("summons letter", () => {
  beforeEach(() => onChanged.mockReset());

  test("edits, saves and previews the text", async () => {
    show();
    expect(button("Salva lettera")).toBeDisabled();
    fireEvent.click(button("Anteprima"));
    await waitFor(() => expect(mocks.server.readSurveyFile).toHaveBeenCalledWith("t", "/s1/letter.pdf"));
    expect(mocks.server.sendSurvey).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Oggetto"), { target: { value: "Nuovo oggetto" } });
    fireEvent.change(screen.getByLabelText("Numero di protocollo"), { target: { value: "456" } });
    fireEvent.change(screen.getByLabelText("Data del protocollo"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Data del protocollo"), { target: { value: "2026-12-19" } });
    fireEvent.change(screen.getByLabelText("Riga 2, colonna 2"), { target: { value: "9-12" } });
    expect(button(/Scarica tutte/)).toBeDisabled();
    fireEvent.click(button("Salva e vedi anteprima"));
    await waitFor(() => expect(button("Anteprima")).toBeEnabled());
    expect(mocks.server.sendSurvey).toHaveBeenCalledWith("t", "PATCH", "/s1", {
      letter_config: expect.objectContaining({ subject: "Nuovo oggetto", protocol_number: "456", protocol_date: "2026-12-19", table: { headers: ["Giorno", "Mattina"], rows: [["Martedì", "8-13"], ["Venerdì", "9-12"]] } }),
    });
    fireEvent.change(screen.getByLabelText("Nome di chi firma"), { target: { value: "Altro" } });
    fireEvent.click(button("Salva lettera"));
    expect(await screen.findByText("Lettera salvata.")).toBeInTheDocument();
    fireEvent.click(button("Scarica tutte (2)"));
    await waitFor(() => expect(mocks.server.downloadSurveyFile).toHaveBeenCalledWith("t", "/s1/letters.pdf", "Indagine 28 - lettere.pdf"));
  });

  test("edits the table of the days", () => {
    const change = vi.fn();
    const table = { headers: ["Giorno", "Ore"], rows: [["Lunedì"], ["Martedì", "8"]] };
    const { rerender } = render(<LetterTableEditor table={table} onChange={change} />);
    fireEvent.change(screen.getByLabelText("Titolo colonna 2"), { target: { value: "Orario" } });
    expect(change).toHaveBeenLastCalledWith({ headers: ["Giorno", "Orario"], rows: table.rows });
    fireEvent.change(screen.getByLabelText("Riga 1, colonna 1"), { target: { value: "Giovedì" } });
    expect(change).toHaveBeenLastCalledWith({ headers: table.headers, rows: [["Giovedì", ""], ["Martedì", "8"]] });
    fireEvent.click(button("Togli riga 1"));
    expect(change).toHaveBeenLastCalledWith({ headers: table.headers, rows: [["Martedì", "8"]] });
    fireEvent.click(button("Aggiungi giorno"));
    expect(change).toHaveBeenLastCalledWith({ headers: table.headers, rows: [...table.rows, ["", ""]] });
    fireEvent.click(button("Aggiungi colonna"));
    expect(change).toHaveBeenLastCalledWith({ headers: ["Giorno", "Ore", ""], rows: [["Lunedì", ""], ["Martedì", "8", ""]] });
    fireEvent.click(button("Togli ultima colonna"));
    expect(change).toHaveBeenLastCalledWith({ headers: ["Giorno"], rows: [["Lunedì"], ["Martedì"]] });
    rerender(<LetterTableEditor table={{ headers: [], rows: [] }} onChange={change} />);
    expect(button("Aggiungi giorno")).toBeDisabled();
  });

  test("changes the sheets of the letter", async () => {
    show();
    fireEvent.change(screen.getByLabelText("Fogli 1"), { target: { value: "" } });
    fireEvent.click(screen.getByText("Salva fogli"));
    expect(await screen.findByText(/sia il comune sia i fogli/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Fogli 1"), { target: { value: "8-10" } });
    fireEvent.click(screen.getByRole("checkbox", { name: /Scegli di nuovo/ }));
    fireEvent.click(screen.getByText("Salva fogli"));
    expect(await screen.findByText("Fogli salvati.")).toBeInTheDocument();
    expect(mocks.server.sendSurvey).toHaveBeenCalledWith("t", "PATCH", "/s1", { letter_area: [{ comune: "Uras", fogli: ["8", "9", "10"] }], reselect: true });
  });

  test("a reader sees everything and changes nothing", async () => {
    await openLot(lot({ items: [letter({ status: "sent" })] }), { canManage: false });
    expect(screen.getByLabelText("Oggetto")).toBeDisabled();
    for (const name of ["Salva lettera", "Prepara su Poste", "Crea bozze", "Vedi lettera", "Annulla lettera"]) expect(screen.queryByRole("button", { name })).toBeNull();
    expect(screen.getByText("Crea bozze")).toBeInTheDocument();
    expect(mocks.server.readSurvey).not.toHaveBeenCalledWith("t", "/s1/poste/accounts");
  });
});

describe("dispatch with Poste", () => {
  beforeEach(() => onChanged.mockReset());

  test("with one account prepares the letters after a confirmation", async () => {
    // Two pages of people: one already has a letter, one lost the address, one died.
    const items = [person({ letter_status: "sent" }), person({ address_complete: false }), person({ deceased: true }), ...Array.from({ length: 57 }, () => person())];
    show({ lots: [lot()], answers: { "/s1/contacts": { items, total: 120 } } });
    expect(await screen.findByText("114 lettere")).toBeInTheDocument();
    expect(screen.getByText(/divise in 3 gruppi/)).toBeInTheDocument();
    await screen.findByRole("option", { name: "Conto uno · uno@example.it" });
    fireEvent.click(button("Prepara su Poste"));
    expect(screen.getByText(/Partiranno dall'account Conto uno \(uno@example.it\)/)).toBeInTheDocument();
    fireEvent.click(button("Annulla"));
    fireEvent.click(button("Prepara su Poste"));
    mocks.server.sendSurvey.mockResolvedValue([lot()]);
    fireEvent.click(button("Prepara"));
    expect(await screen.findByText(/1 lettera in preparazione/)).toBeInTheDocument();
    expect(mocks.server.sendSurvey).toHaveBeenCalledWith("t", "POST", LOTS, { credential_id: 1 });
    expect(onChanged).toHaveBeenCalled();
    expect(await screen.findByRole("region", { name: "Lettere 1/1" })).toBeInTheDocument();
  });

  test("with more accounts the operator chooses", async () => {
    show({ answers: { "/s1/poste/accounts": [ACCOUNT, { id: 2, label: "Conto due", username: "due@example.it" }] } });
    const select = await screen.findByLabelText("Account Poste da cui partono");
    await screen.findByRole("option", { name: /Conto due/ });
    expect(select).toHaveValue("");
    await screen.findByText("1 lettera");
    expect(button("Prepara su Poste")).toBeDisabled();
    fireEvent.change(select, { target: { value: "2" } });
    expect(button("Prepara su Poste")).toBeEnabled();
  });

  test("says what is missing before preparing", async () => {
    const base = survey();
    const { unmount } = show({ opened: { ...base, letter_config: { ...base.letter_config, protocol_number: "" } }, answers: { "/s1/poste/accounts": [] } });
    expect(await screen.findByText(/numero e data di protocollo/)).toBeInTheDocument();
    expect(await screen.findByText(/Nessun account Poste/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Oggetto"), { target: { value: "x" } });
    expect(screen.getByText(/Salva prima le modifiche/)).toBeInTheDocument();
    unmount();
    const dateless = show({ opened: { ...base, letter_config: { ...base.letter_config, protocol_date: null } } });
    expect(await screen.findByText(/numero e data di protocollo/)).toBeInTheDocument();
    dateless.unmount();
    show({ answers: { "/s1/contacts": { items: [], total: 0 }, "/s1/poste/accounts": new Error("Account non letti") } });
    expect(await screen.findByText(/Nessuna lettera da preparare/)).toBeInTheDocument();
    expect(await screen.findByText("Account non letti")).toBeInTheDocument();
    expect(screen.getByText("Nessuna lettera preparata finora.")).toBeInTheDocument();
  });

  test("a failed count blocks the preparation", async () => {
    const { unmount } = show({ answers: { "/s1/contacts": new Error("Conteggio non riuscito") } });
    expect(await screen.findByText("Conteggio non riuscito")).toBeInTheDocument();
    expect(button("Prepara su Poste")).toBeDisabled();
    unmount();
    // Leaving the page while the people are being counted is harmless.
    let answer: (value: unknown) => void = () => undefined;
    const late = show({ answers: { "/s1/contacts": new Promise((resolve) => { answer = resolve; }) } });
    expect(await screen.findByText("lettere", { selector: "strong" })).toBeInTheDocument();
    late.unmount();
    await act(async () => answer({ items: [], total: 0 }));
    expect(screen.queryByText("lettere")).toBeNull();
  });

  test("reports lots and letters that cannot be read", async () => {
    const { unmount } = show({ answers: { [LOTS]: new Error("Spedizioni non lette") } });
    expect(screen.getByText("Caricamento spedizioni...")).toBeInTheDocument();
    expect(await screen.findByText("Spedizioni non lette")).toBeInTheDocument();
    unmount();
    show({ lots: [lot()], answers: { [`${LOTS}/l1`]: new Error("Gruppo non letto") } });
    const row = await screen.findByRole("button", { name: /Lettere 1\/1/ });
    fireEvent.click(row);
    expect(screen.getByText("Caricamento lettere...")).toBeInTheDocument();
    expect(await screen.findByText("Gruppo non letto")).toBeInTheDocument();
    fireEvent.click(row);
    expect(screen.queryByText("Gruppo non letto")).toBeNull();
  });

  test("guides the steps and leaves INVIA to the operator", async () => {
    await openLot(lot({ counts: { cancel_requested: 1 }, portal_snapshot: { foreign_drafts: [{ draft_id: "9", name: "ALTRA", status: "x" }], duplicate_names: ["GAIA R1"] } }));
    const steps = screen.getByRole("list", { name: "Passi della spedizione" });
    expect(steps).toHaveTextContent("con l'account conto@example.it");
    expect(steps).toHaveTextContent("premi INVIA");
    expect(screen.queryByRole("button", { name: /INVIA$/ })).toBeNull();
    expect(screen.getByText(/ALTRA/)).toBeInTheDocument();
    expect(screen.getByText(/Bozze doppie: GAIA R1/)).toBeInTheDocument();
    for (const [name, kind] of [["Controlla indirizzi", "addresses"], ["Crea bozze", "drafts"], ["Aggiorna da Poste", "reconcile"], ["Elimina bozze annullate", "delete"]]) {
      fireEvent.click(button(name));
      await waitFor(() => expect(mocks.server.sendSurvey).toHaveBeenLastCalledWith("t", "POST", `${LOTS}/l1/jobs`, { kind }));
      await waitFor(() => expect(button(name)).toBeEnabled());
    }
  });

  test("only one kind of warning is shown when only one exists", async () => {
    const { unmount } = await openLot(lot({ portal_snapshot: { foreign_drafts: [{ draft_id: "9", name: "ALTRA", status: "x" }] } }));
    expect(screen.queryByText(/Bozze doppie/)).toBeNull();
    unmount();
    await openLot(lot({ portal_snapshot: { duplicate_names: ["GAIA R1"] } }));
    expect(screen.queryByText(/non sono di questo gruppo/)).toBeNull();
  });

  test("follows a job by itself until it ends", async () => {
    const job = { id: 1, mode: "poste_dispatch_drafts", status: "processing", error_detail: "Riprovo", created_at: "x", credential_id: 1, requested_by_user_id: 1 };
    const interval = vi.spyOn(window, "setInterval");
    const { unmount } = await openLot(lot({ active_job: job }));
    expect(screen.getByText(/In corso: creazione delle bozze.*Riprovo/)).toBeInTheDocument();
    expect(button("Crea bozze")).toBeDisabled();
    const timer = interval.mock.calls.find(([, delay]) => delay === 10_000)!;
    act(() => (timer[0] as () => void)());
    expect(onChanged).toHaveBeenCalledOnce();
    unmount();
    await openLot(lot({ active_job: { ...job, error_detail: null } }));
    expect(screen.getByText(/La pagina si aggiorna da sola\.$/)).toBeInTheDocument();
  });

  test("corrects, accepts, shows and cancels a letter", async () => {
    await openLot(lot({ items: [letter({ address_review: { reason: "Via non trovata", problems: ["civico"], suggestions: ["VIA A", "VIA B"] }, error_detail: "Errore Poste", price_amount: 1.25 })] }));
    const row = within(screen.getByRole("list", { name: "Lettere" }));
    expect(row.getByText("Via non trovata · civico")).toBeInTheDocument();
    expect(row.getByText(/VIA A \| VIA B/)).toBeInTheDocument();
    expect(row.getByText("Errore Poste")).toBeInTheDocument();
    fireEvent.click(row.getByRole("button", { name: "Vedi lettera" }));
    await waitFor(() => expect(mocks.server.readSurveyFile).toHaveBeenCalledWith("t", `${ITEM}/document`));
    fireEvent.click(await row.findByRole("button", { name: "Correggi destinatario" }));
    fireEvent.change(row.getByLabelText("Via e numero"), { target: { value: " VIA NUOVA 2 " } });
    fireEvent.submit(row.getByRole("form"));
    await waitFor(() => expect(mocks.server.sendSurvey).toHaveBeenCalledWith("t", "PUT", `${ITEM}/recipient`, { name: "ESEMPIO ANNA", name_extra: "", address: "VIA NUOVA 2", cap: "09099", city: "URAS", province: "OR" }));
    await waitFor(() => expect(row.queryByRole("form")).toBeNull());
    fireEvent.click(row.getByRole("button", { name: "Usa indirizzo manuale" }));
    await waitFor(() => expect(mocks.server.sendSurvey).toHaveBeenCalledWith("t", "POST", `${ITEM}/manual-address`));
    await waitFor(() => expect(row.getByRole("button", { name: "Annulla lettera" })).toBeEnabled());
    fireEvent.click(row.getByRole("button", { name: "Annulla lettera" }));
    await waitFor(() => expect(mocks.server.sendSurvey).toHaveBeenCalledWith("t", "POST", `${ITEM}/cancel`));
  });

  test("names every state in plain words", async () => {
    await openLot(lot({ items: ["sent", "cancelled", "draft_error", "letter_missing", "draft_uncertain", "draft_priced", "address_ok"].map((status) => letter({ id: status, status })) }));
    for (const text of ["Spedita", "Annullata", "Bozza non riuscita", "Non trovata su Poste", "Bozza da controllare su Poste", "Pronta per INVIA", "Pronta per la bozza", /solo se non lo è, annulla/]) expect(screen.getByText(text)).toBeInTheDocument();
    expect(letterStatus("altro")).toBe("altro");
    expect(jobLabel("altro")).toBe("altro");
    expect(letterCounts({})).toBe("Nessuna lettera");
    expect(letterCounts({ sent: 2, draft_priced: 1 })).toBe("Spedita: 2 · Pronta per INVIA: 1");
  });
});
