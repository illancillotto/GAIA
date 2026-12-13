import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import Page from "@/app/ruolo/tributi/solleciti/modifica/[itemId]/page";
import { UtenzeCreateSubjectTrigger } from "@/components/utenze/utenze-create-subject-trigger";

const api = vi.hoisted(() => ({ notice: vi.fn(), create: vi.fn(), anpr: vi.fn() }));
vi.mock("@/lib/use-session-bootstrap", () => ({ useSessionBootstrap: () => ({ token: "operatore" }) }));
vi.mock("@/lib/api", () => ({ request: api.notice, createUtenzeSubject: api.create, previewLookupUtenzeAnprByCf: api.anpr }));
vi.mock("@/components/ruolo/module-page", () => ({
  RuoloModulePage: ({ title, children }: { title: string; children: React.ReactNode }) => <main><h1>{title}</h1>{children}</main>,
}));

beforeEach(() => {
  vi.resetAllMocks();
  api.notice.mockResolvedValue({ number: "2021-001", name: "Mario Rossi" });
});
afterEach(cleanup);

async function startFromNotice() {
  render(await Page({ params: Promise.resolve({ itemId: "source" }) }));
  fireEvent.click(await screen.findByRole("button", { name: "Crea destinatario in Utenze" }));
  return screen.getByRole("dialog");
}

function enter(dialog: HTMLElement, fields: Record<string, string>) {
  for (const [label, value] of Object.entries(fields)) {
    fireEvent.change(within(dialog).getByLabelText(label, { exact: true }), { target: { value } });
  }
}

it("creates and selects an heir through the real Utenze form", async () => {
  api.create.mockResolvedValue({ id: "created", person: { cognome: "D’Ambrò", nome: "Anna", codice_fiscale: "DMRNNA80A41G113P" } });
  let finishLookup!: (value: object) => void;
  api.anpr.mockImplementation(() => new Promise(resolve => { finishLookup = resolve; }));
  const dialog = await startFromNotice();
  expect(api.notice).toHaveBeenCalledWith(
    "/ruolo/tributi/solleciti/items/source/modifica",
    expect.objectContaining({ headers: { Authorization: "Bearer operatore" } }),
  );
  expect(within(dialog).getByRole("button", { name: "Recupera dati" })).toBeDisabled();
  fireEvent.click(within(dialog).getByRole("button", { name: "Crea utente" }));
  expect(within(dialog).getByText(/Compila i dati principali/)).toBeVisible();

  enter(dialog, {
    Cognome: "D’Ambrò", Nome: "Anna", "Codice fiscale": "dmrnna80a41g113p",
    "Data di nascita": "1980-01-01", "Comune di nascita": "Oristano",
    "Indirizzo di residenza": "Via Roma 1", "Comune di residenza": "Oristano (OR)",
    CAP: "09170", Email: "anna@example.org", Telefono: "0783000000",
    Note: "Recapito verificato dall’ufficio", "ID esterno sorgente (source_external_id)": "UT-14",
  });
  fireEvent.click(within(dialog).getByRole("checkbox", { name: /Richiede revisione/ }));
  fireEvent.click(within(dialog).getByRole("button", { name: "Recupera dati" }));
  expect(within(dialog).getByRole("button", { name: "Recupero in corso…" })).toBeDisabled();
  expect(api.anpr).toHaveBeenCalledWith("operatore", "DMRNNA80A41G113P");
  await act(async () => finishLookup({ anpr_id: " 1337 ", stato_anpr: "alive", calls_made: 1, message: "Trovato" }));
  expect(within(dialog).getByText("1337")).toBeVisible();
  expect(within(dialog).getByText(/1 chiamata.e PDND/)).toBeVisible();
  fireEvent.click(within(dialog).getByRole("button", { name: "Crea utente" }));
  expect(await screen.findByText("D’Ambrò Anna")).toBeVisible();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(api.create).toHaveBeenCalledWith("operatore", {
    subject_type: "person", source_name_raw: "D_Ambro_Anna_DMRNNA80A41G113P", source_external_id: "UT-14",
    nas_folder_letter: "D", requires_review: true,
    person: {
      cognome: "D’Ambrò", nome: "Anna", codice_fiscale: "DMRNNA80A41G113P",
      data_nascita: "1980-01-01", comune_nascita: "Oristano", indirizzo: "Via Roma 1",
      comune_residenza: "Oristano (OR)", cap: "09170", email: "anna@example.org", telefono: "0783000000",
      note: "Recapito verificato dall’ufficio", anpr_id: "1337", stato_anpr: "alive",
      data_decesso: null, luogo_decesso_comune: null,
    },
  });
});

it("creates a company as coobligor after resolving a duplicate fiscal code", async () => {
  const duplicate = "Codice fiscale già presente (riesaminare l'identificativo)";
  api.create.mockRejectedValueOnce(new Error(duplicate)).mockRejectedValueOnce(new Error("Utenze temporaneamente non disponibile"))
    .mockResolvedValueOnce({ id: "company", company: { ragione_sociale: "Nuova Impresa", partita_iva: "12345678910" } });
  const dialog = await startFromNotice();
  fireEvent.change(within(dialog).getByLabelText("Tipo anagrafica"), { target: { value: "company" } });
  enter(dialog, {
    "Ragione sociale": "Nuova Impresa", "Partita IVA": "12345678910",
    "Codice fiscale società": "12345678911", "Forma giuridica": "SRL",
    "Sede legale (indirizzo)": "Via Sardegna 2", "Comune sede": "Oristano (OR)", CAP: "09170",
    "Email / PEC": "impresa@example.org", Telefono: "0783000001", Note: "Comunicazioni dirigenza",
    "Source name raw — override manuale": "NUOVA_IMPRESA",
  });
  const submit = within(dialog).getByRole("button", { name: "Crea utente" });
  fireEvent.click(submit);
  expect(await screen.findByText(duplicate)).toBeVisible();
  fireEvent.keyDown(window, { key: "Escape" });
  expect(screen.queryByText(duplicate)).toBeNull();
  enter(dialog, { "Codice fiscale società": "12345678910" });
  fireEvent.click(submit);
  expect(await within(dialog).findByText("Utenze temporaneamente non disponibile")).toBeVisible();
  fireEvent.click(submit);
  expect(await screen.findByText("Nuova Impresa")).toBeVisible();
  fireEvent.change(screen.getByLabelText("Qualifica"), { target: { value: "coobligor" } });
  expect(api.create).toHaveBeenLastCalledWith("operatore", expect.objectContaining({
    subject_type: "company", source_name_raw: "NUOVA_IMPRESA",
    company: {
      ragione_sociale: "Nuova Impresa", partita_iva: "12345678910", codice_fiscale: "12345678910",
      forma_giuridica: "SRL", sede_legale: "Via Sardegna 2", comune_sede: "Oristano (OR)",
      cap: "09170", email_pec: "impresa@example.org", telefono: "0783000001", note: "Comunicazioni dirigenza",
    },
  }));
});

it("preserves ordinary Utenze creation without a notice callback", async () => {
  api.create.mockResolvedValue({ id: "standalone" });
  render(<UtenzeCreateSubjectTrigger token="operatore" />);
  fireEvent.click(screen.getByRole("button", { name: "Crea nuovo utente" }));
  const dialog = screen.getByRole("dialog");
  fireEvent.keyDown(window, { key: "Tab" });
  expect(dialog).toBeVisible();
  fireEvent.keyDown(window, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Crea nuovo utente" }));
  const reopened = screen.getByRole("dialog");
  enter(reopened, { Cognome: "Bianchi", Nome: "Lucia", "Codice fiscale": "BNCLCU80A41G113P" });
  fireEvent.click(within(reopened).getByRole("button", { name: "Crea utente" }));
  await act(async () => {});
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(api.create).toHaveBeenCalledOnce();
});

it("reports an unavailable ANPR lookup and preserves editable contact fields", async () => {
  api.anpr.mockRejectedValueOnce(new Error("ANPR non disponibile"))
    .mockResolvedValueOnce({ stato_anpr: "deceased", data_decesso: "2026-03-19T10:00:00", message: "Dato da verificare" });
  const dialog = await startFromNotice();
  enter(dialog, { Cognome: "Bianchi", Nome: "Lucia", "Codice fiscale": "BNCLCU80A41G113P", Email: "lucia@example.org" });
  fireEvent.click(within(dialog).getByRole("button", { name: "Recupera dati" }));
  expect(await within(dialog).findByText("ANPR non disponibile")).toBeVisible();
  expect(within(dialog).getByLabelText("Email")).toHaveValue("lucia@example.org");
  fireEvent.click(within(dialog).getByRole("button", { name: "Recupera dati" }));
  expect(await within(dialog).findByText("Dato da verificare")).toBeVisible();
  expect(within(dialog).getByLabelText("Data decesso")).toHaveValue("2026-03-19");
  enter(dialog, { "Stato ANPR (stato_anpr)": "deceased", "Data decesso": "2026-03-20", "Comune decesso / luogo": "Oristano" });
  expect(within(dialog).getByLabelText("Comune decesso / luogo")).toHaveValue("Oristano");
  fireEvent.click(within(dialog).getByRole("button", { name: "Annulla" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(api.create).not.toHaveBeenCalled();
});

it("keeps the form open during interaction and supports each dismissal control", async () => {
  const parentAction = vi.fn();
  render(<div onPointerDown={parentAction} onMouseDown={parentAction}><UtenzeCreateSubjectTrigger token="operatore" /></div>);
  const open = screen.getByRole("button", { name: "Crea nuovo utente" });
  fireEvent.click(open);
  const dialog = screen.getByRole("dialog");
  fireEvent.pointerDown(dialog);
  fireEvent.mouseDown(dialog);
  expect(parentAction).not.toHaveBeenCalled();
  expect(dialog).toBeVisible();
  fireEvent.click(within(dialog).getByRole("button", { name: "Chiudi", exact: true }));
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(open);
  fireEvent.click(screen.getByRole("button", { name: "Chiudi finestra nuovo utente" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(api.create).not.toHaveBeenCalled();
});

it("keeps the new recipient editable after errors without usable service details", async () => {
  api.anpr.mockRejectedValue(new DOMException("Provider connection aborted", "AbortError"));
  api.create.mockRejectedValueOnce(new DOMException("Utenze connection aborted", "AbortError"))
    .mockResolvedValueOnce({ id: "created", person: { nome: "Anna", cognome: "Bianchi", codice_fiscale: "BNCNNA80A41G113P" } });
  const dialog = await startFromNotice();
  const kind = within(dialog).getByLabelText("Tipo anagrafica");
  fireEvent.change(kind, { target: { value: "company" } });
  fireEvent.change(kind, { target: { value: "person" } });
  enter(dialog, { Cognome: "Bianchi", Nome: "Anna", "Codice fiscale": "BNCNNA80A41G113P" });
  fireEvent.click(within(dialog).getByRole("button", { name: "Recupera dati" }));
  expect(await within(dialog).findByText(/Provider connection aborted|Errore interrogazione ANPR/)).toBeVisible();
  fireEvent.click(within(dialog).getByRole("button", { name: "Crea utente" }));
  expect(await within(dialog).findByText(/Utenze connection aborted|Errore creazione utente/)).toBeVisible();
  expect(within(dialog).getByLabelText("Codice fiscale")).toHaveValue("BNCNNA80A41G113P");
  fireEvent.click(within(dialog).getByRole("button", { name: "Crea utente" }));
  expect(await screen.findByText("Bianchi Anna")).toBeVisible();
});

it("retains the company details when closing duplicate warnings with either control", async () => {
  const duplicate = "Il codice fiscale risulta già presente in Utenze";
  api.create.mockRejectedValue(new Error(duplicate));
  const dialog = await startFromNotice();
  fireEvent.change(within(dialog).getByLabelText("Tipo anagrafica"), { target: { value: "company" } });
  enter(dialog, { "Ragione sociale": "Impresa", "Partita IVA": "12345678910" });
  const create = within(dialog).getByRole("button", { name: "Crea utente" });
  fireEvent.click(create);
  expect(await screen.findByText(duplicate)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Chiudi avviso duplicato" }));
  expect(screen.queryByText(duplicate)).toBeNull();
  expect(within(dialog).getByLabelText("Partita IVA")).toHaveValue("12345678910");
  fireEvent.click(create);
  expect(await screen.findByText(duplicate)).toBeVisible();
  const buttons = screen.getAllByRole("button", { name: "Chiudi", exact: true });
  fireEvent.click(buttons[1]!);
  expect(screen.queryByText(duplicate)).toBeNull();
  expect(within(dialog).getByLabelText("Ragione sociale")).toHaveValue("Impresa");
});
