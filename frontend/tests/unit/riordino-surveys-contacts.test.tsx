import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { ContactsTab } from "@/components/riordino/surveys/contacts-tab";
import type { SurveyContactRow } from "@/types/riordino-survey";
import { mockSurveyServer, person, personDetail, survey } from "./riordino-surveys-fixtures";

const mocks = vi.hoisted(() => ({ server: {} as Record<string, ReturnType<typeof vi.fn>> }));
vi.mock("@/lib/riordino-survey-api", () => Object.fromEntries(["readSurvey", "sendSurvey", "uploadSurveyFile", "readSurveyFile", "downloadSurveyFile", "openSurveyPdf"].map((key) => [key, (...args: unknown[]) => mocks.server[key](...args)])));
vi.mock("@/lib/use-session-bootstrap", () => ({ useSessionBootstrap: vi.fn() }));

const onChanged = vi.fn();
function show(items: SurveyContactRow[], { total = items.length, canManage = true, extra = {} as Record<string, unknown> } = {}) {
  mocks.server = mockSurveyServer({ "/s1/contacts": { items, total }, "/s1/contacts/c1": personDetail(), ...extra });
  mocks.server.sendSurvey.mockResolvedValue({ changed: 1, selected_total: 7 });
  return render(<ContactsTab access={{ token: "t", canManage }} survey={survey()} revision={0} onChanged={onChanged} />);
}
const lastPath = () => mocks.server.readSurvey.mock.lastCall![1] as string;
const button = (name: string | RegExp) => screen.getByRole("button", { name });

describe("people of a survey", () => {
  beforeEach(() => onChanged.mockReset());

  test("lists who can be summoned and who cannot", async () => {
    show([
      person(),
      person({ id: "c2", display_name: "SENZA VIA", address: null, province: null, address_complete: false, selected_for_letter: false }),
      person({ id: "c3", display_name: "DECEDUTO SCELTO", deceased: true }),
      person({ id: "c4", display_name: "SPEDITA", letter_status: "sent", declaration_status: "signed" }),
      person({ id: "c5", display_name: "IN BOZZA", letter_status: "draft_priced", address: null, cap: null, city: null, province: null }),
    ]);
    expect(screen.getByRole("status")).toHaveTextContent("Caricamento persone");
    const box = (name: string) => screen.getByRole("checkbox", { name: `Convoca ${name}` });
    await screen.findByText("ESEMPIO ANNA");
    expect(box("ESEMPIO ANNA")).toBeEnabled();
    expect(box("SENZA VIA")).toBeDisabled();
    expect(box("DECEDUTO SCELTO")).toBeEnabled();
    expect(box("SPEDITA")).toBeDisabled();
    expect(screen.getByText("Via Esempio 1, 09099 Uras (OR)", { selector: "tr:first-child td" })).toBeInTheDocument();
    expect(screen.getByText("09099 Uras")).toBeInTheDocument();
    expect(screen.getByText("—")).toBeInTheDocument();
    expect(screen.getByText("Lettera spedita")).toBeInTheDocument();
    expect(screen.getByText("Lettera in preparazione")).toBeInTheDocument();
    expect(screen.getByText("Dichiarazione firmata")).toBeInTheDocument();
    fireEvent.click(box("ESEMPIO ANNA"));
    expect(await screen.findByText("In tutto 7 persone da convocare.")).toBeInTheDocument();
    expect(mocks.server.sendSurvey).toHaveBeenCalledWith("t", "POST", "/s1/contacts/selection", { contact_ids: ["c1"], selected: false });
    expect(onChanged).toHaveBeenCalledOnce();
  });

  test("searches, filters and pages on the server", async () => {
    show([person()], { total: 120 });
    await screen.findByText("ESEMPIO ANNA");
    fireEvent.click(button("Successiva"));
    await waitFor(() => expect(lastPath()).toContain("page=2"));
    fireEvent.click(await screen.findByRole("button", { name: "Precedente" }));
    await waitFor(() => expect(lastPath()).toContain("page=1&"));
    fireEvent.change(screen.getByLabelText("Mostra"), { target: { value: "incomplete" } });
    await waitFor(() => expect(lastPath()).toContain("filter=incomplete"));
    fireEvent.change(screen.getByLabelText("Cerca persona"), { target: { value: "anna" } });
    await waitFor(() => expect(lastPath()).toContain("q=anna"));
    expect(await screen.findByText(/restringi la ricerca/)).toBeInTheDocument();
    fireEvent.click(button("Scarica Excel"));
    await waitFor(() => expect(mocks.server.downloadSurveyFile).toHaveBeenCalledWith("t", "/s1/contacts.xlsx?filter=incomplete", "Indagine 28.xlsx"));
  });

  test("summons everybody in the filter, after a confirmation", async () => {
    show([person()], { total: 60 });
    await screen.findByText("ESEMPIO ANNA");
    fireEvent.click(button("Convoca tutte"));
    expect(screen.getByText("Convocare 60 persone?")).toBeInTheDocument();
    fireEvent.click(button("Annulla"));
    expect(mocks.server.sendSurvey).not.toHaveBeenCalled();
    fireEvent.click(button("Convoca tutte"));
    fireEvent.click(button("Conferma"));
    await waitFor(() => expect(mocks.server.sendSurvey).toHaveBeenCalledWith("t", "POST", "/s1/contacts/selection", { filter: "all", selected: true }));
  });

  test("with a search only the people found are touched", async () => {
    show([person()]);
    fireEvent.change(screen.getByLabelText("Cerca persona"), { target: { value: "anna" } });
    await screen.findByText("1 persona in elenco:");
    fireEvent.click(button("Non convocare nessuna"));
    fireEvent.click(button("Conferma"));
    await waitFor(() => expect(mocks.server.sendSurvey).toHaveBeenCalledWith("t", "POST", "/s1/contacts/selection", { contact_ids: ["c1"], selected: false }));
  });

  test("an empty list, a failed one and a reader without write actions", async () => {
    const { unmount } = show([]);
    expect(await screen.findByText("Nessuna persona trovata.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Convoca tutte" })).toBeNull();
    unmount();
    const failed = show([], { extra: { "/s1/contacts": new Error("Elenco non letto") } });
    expect(await screen.findByRole("alert")).toHaveTextContent("Elenco non letto");
    failed.unmount();
    show([person()], { canManage: false });
    await screen.findByText("ESEMPIO ANNA");
    expect(screen.getByRole("checkbox")).toBeDisabled();
    for (const name of ["Aggiungi persona", "Convoca tutte", "Cerca nuovi proprietari nel catasto"]) expect(screen.queryByRole("button", { name })).toBeNull();
  });

  test("looks for new holders in the cadastre", async () => {
    show([person()]);
    mocks.server.sendSurvey.mockResolvedValueOnce({ added: 2, parcels_added: 1 }).mockResolvedValueOnce({ added: 0, parcels_added: 0 }).mockRejectedValueOnce("x");
    fireEvent.click(button(/Cerca nuovi/));
    expect(await screen.findByText("Aggiunte 2 persone dal catasto.")).toBeInTheDocument();
    fireEvent.click(button(/Cerca nuovi/));
    expect(await screen.findByText("Nessun nuovo proprietario nel catasto.")).toBeInTheDocument();
    fireEvent.click(button(/Cerca nuovi/));
    expect(await screen.findByText("Operazione non riuscita")).toBeInTheDocument();
  });

  test("adds a person from PuntoFisco and goes straight to the declaration", async () => {
    show([person()]);
    fireEvent.click(button("Aggiungi persona"));
    const dialog = screen.getByRole("dialog", { name: "Aggiungi persona" });
    const read = within(dialog).getByRole("button", { name: "Leggi i dati" });
    expect(read).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText(/PuntoFisco/), { target: { value: "testo" } });
    const fields = { tax_code: "XXXYYY70A01H501Z", kind: "PF", last_name: "ESEMPIO", first_name: "FRANCA" };
    mocks.server.sendSurvey.mockResolvedValueOnce({ fields: { kind: "PG", company_name: "PROVA SRL" }, warnings: [] }).mockResolvedValueOnce({ fields, warnings: ["CAP mancante"] });
    fireEvent.click(read);
    await waitFor(() => expect(within(dialog).getByLabelText("Denominazione")).toHaveValue("PROVA SRL"));
    fireEvent.click(read);
    expect(await within(dialog).findByText("CAP mancante")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Nome")).toHaveValue("FRANCA");
    mocks.server.sendSurvey.mockResolvedValueOnce(personDetail());
    fireEvent.submit(within(dialog).getByRole("form"));
    expect(await screen.findByRole("dialog", { name: "ESEMPIO ANNA" })).toBeInTheDocument();
    expect(mocks.server.sendSurvey).toHaveBeenLastCalledWith("t", "POST", "/s1/contacts", expect.objectContaining({ ...fields, source: "puntofisco", address: null, deceased: false }));
    expect(screen.getByRole("tab", { name: "Dichiarazione" })).toHaveAttribute("aria-selected", "true");
  });

  test("adds a company by hand, and can give up", async () => {
    show([person()]);
    fireEvent.click(button("Aggiungi persona"));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Tipo"), { target: { value: "PG" } });
    fireEvent.change(within(dialog).getByLabelText("Denominazione"), { target: { value: "PROVA SRL" } });
    fireEvent.click(within(dialog).getByRole("checkbox"));
    mocks.server.sendSurvey.mockRejectedValueOnce(new Error("Già presente"));
    fireEvent.submit(within(dialog).getByRole("form"));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Già presente");
    expect(mocks.server.sendSurvey.mock.lastCall![3]).toMatchObject({ source: "manuale", kind: "PG", company_name: "PROVA SRL", deceased: true });
    fireEvent.click(within(dialog).getByRole("button", { name: "Chiudi" }));
    expect(dialog).not.toBeInTheDocument();
  });

  test("opens a person from the name and the declaration in one click", async () => {
    show([person()]);
    fireEvent.click(await screen.findByRole("button", { name: "ESEMPIO ANNA" }));
    expect(screen.getByRole("tab", { name: "Dati" })).toHaveAttribute("aria-selected", "true");
    fireEvent.click(button("Chiudi"));
    fireEvent.click(button("Dichiarazione di ESEMPIO ANNA"));
    expect(await screen.findByLabelText("Provenienza del terreno")).toBeVisible();
  });
});
