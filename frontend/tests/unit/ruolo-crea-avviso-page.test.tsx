import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import CreaAvvisoPage from "@/app/ruolo/crea-avviso/page";
import { ApiError } from "@/lib/api";

const api = vi.hoisted(() => ({ readCreaAvviso: vi.fn(), sendCreaAvviso: vi.fn(), downloadCreaAvvisoDocument: vi.fn() }));
const session = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ruolo-crea-avviso-api", () => api);
vi.mock("@/lib/use-session-bootstrap", () => ({ useSessionBootstrap: session }));
vi.mock("@/components/ruolo/module-page", () => ({ RuoloModulePage: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));

const YEAR = new Date().getFullYear() - 1;
const SUBJECT = { subject_id: "s1", subject_type: "person", codice_fiscale: "RSSMRA80A01H501U", partita_iva: null, display_name: "Rossi Mario", indirizzo: "Via Roma 1", comune: "Arborea", cap: "09092" };
const COMPANY = { ...SUBJECT, subject_id: "s2", subject_type: "company", codice_fiscale: null, partita_iva: "01234567890", display_name: "Acme Srl", indirizzo: null, comune: null, cap: null };
const RATE = { anno_tributario: YEAR, aliquota_0648: "0.003042", aliquota_0985: "0.002172", costo_0668: "40.743", notes: "delibera", updated_at: null };
const UTENZA = { sup_irrigabile_mq: "900", ind_spese_fisse: "1", esente_0648: true, num_distretto: 8 };
const PARCEL = { cat_particella_id: "p1", comune_nome: "Arborea", codice_catastale: "A357", cod_comune_capacitas: 1, sezione_catastale: null, foglio: "5", particella: "10", subalterno: null, superficie_mq: "1000", num_distretto: "8", distretto: "8", distretto_source: "utenza", distretto_anno: null, distretto_attuale: null, distretti_ruolo: [], indice_distretto: "0.6", utenza: UTENZA, available: true, conflicts: [] };
const CONFLICT = { avviso_id: "a9", codice_cnc: "CNC9", nominativo: "Bianchi", codice_fiscale: "BNCLGU", foglio: "5", particella: "12", subalterno: null, reason: "whole_blocks_sub" };
const PARCELS = [
  PARCEL,
  { ...PARCEL, cat_particella_id: "p2", particella: "11", subalterno: "2", comune_nome: null, superficie_mq: null, num_distretto: null, distretto: null, distretto_source: null, indice_distretto: null, utenza: null },
  { ...PARCEL, cat_particella_id: "p3", particella: "12", subalterno: "1", available: false, conflicts: [CONFLICT, { ...CONFLICT, reason: "sub_blocks_whole", nominativo: null, codice_fiscale: null }, { ...CONFLICT, reason: "same" }] },
  { ...PARCEL, cat_particella_id: "p4", particella: "13", utenza: { ...UTENZA, esente_0648: false }, available: false, conflicts: [] },
  { ...PARCEL, cat_particella_id: "p5", particella: "14", distretto: "18", distretto_source: "ruolo", utenza: null },
];
const OPTIONS = { distretti: [{ codice: "08", nome: "Zinnigas", gruppo: "Canaletta" }, { codice: "09", nome: null, gruppo: "Bassa pressione" }], colture: [{ nome: "MAIS", indice: "1.6" }] };
const LINE = {
  cat_particella_id: "p1", comune_nome: "Arborea", codice_catastale: "A357", sezione_catastale: null, foglio: "5", particella: "10", subalterno: null, num_distretto: "8", distretto_source: "utenza", distretto_anno: null, distretto_attuale: "35", distretti_ruolo: [], superficie_mq: "1000",
  sup_irrigabile_mq: "900", superficie_source: "utenza", indice_spese_fisse: "1", indice_source: "utenza", imponibile: "900", esente_0648: false, calc_0648: "2.74", calc_0985: "1.95", coltura: "MAIS", seconda_coltura: true, sup_irrigata_mq: "900", tariffa_0668_ha: "46.08", calc_0668: "4.15", importo_0648: "3.00", importo_0985: "1.95", importo_0668: "0", motivazione: "rettifica",
};
const PREVIEW = {
  id: null, status: "preview", anno_tributario: YEAR, subject: SUBJECT, aliquota_0648: "0.003042", aliquota_0985: "0.002172",
  partite: [{ codice_partita: "P001", comune_nome: "Arborea", comune_codice: "A357", importo_0648: "3.00", importo_0985: "1.95", importo_0668: "0", lines: [LINE, { ...LINE, cat_particella_id: "p2", particella: "11", superficie_source: "operatore", distretto_source: "operatore", indice_source: "distretto", coltura: "MAIS", seconda_coltura: false, tariffa_0668_ha: null, calc_0668: "0", esente_0648: true, importo_0648: "0", calc_0648: "0", motivazione: null }, { ...LINE, cat_particella_id: "p6", particella: "15", num_distretto: null, distretto_attuale: null, coltura: null }] }],
  totale_0648: "3.00", totale_0985: "3.90", totale_0668: "0", totale: "6.90",
};
const SAVED = { ...PREVIEW, id: "d1", status: "draft" };
const CONFIRMED = { ...SAVED, status: "confirmed", avviso_id: "a1", codice_cnc: "CNC1", notice_number: "2026000123", document_available: true };
const SUMMARY = { id: "d7", status: "draft", anno_tributario: YEAR, codice_fiscale: SUBJECT.codice_fiscale, display_name: "Rossi Mario", totale: "6.90", notice_number: null, avviso_id: null, created_at: "2026-12-01T10:00:00Z", confirmed_at: null };
const OK_CHECK = { codice_fiscale: SUBJECT.codice_fiscale, anno_tributario: YEAR, allowed: true, issues: [] };

let reads: Record<string, unknown>;
let sends: Record<string, unknown>;

function grant(...keys: string[]) {
  session.mockReturnValue({ status: "ready", token: "token", grantedSectionKeys: keys.map((key) => `ruolo.tributi.${key}`) });
}

function reply(table: Record<string, unknown>, key: string) {
  const value = table[key];
  if (value instanceof Error) return Promise.reject(value);
  if (typeof value === "function") return Promise.resolve(value());
  return Promise.resolve(value);
}

beforeEach(() => {
  grant("view", "manage_status", "admin");
  reads = {
    "/bozze?status=draft": [], "/aliquote": [RATE], "/tariffe": OPTIONS, "/soggetti?q=ros": [SUBJECT, COMPANY], [`/soggetti/s1/verifica?anno=${YEAR}`]: OK_CHECK,
    [`/particelle?anno=${YEAR}&comune=Arborea&foglio=5`]: PARCELS, "/bozze/d7": SAVED,
  };
  sends = { "POST /calcolo": PREVIEW, "POST /bozze": SAVED, "PUT /bozze/d1": SAVED, "POST /bozze/d1/conferma": CONFIRMED, "DELETE /bozze/d7": SAVED, "POST /soggetti": SUBJECT };
  api.readCreaAvviso.mockImplementation((_token: string, path: string) => reply(reads, path));
  api.sendCreaAvviso.mockImplementation((_token: string, method: string, path: string) => reply(sends, `${method} ${path}`));
  api.downloadCreaAvvisoDocument.mockResolvedValue(undefined);
});

afterEach(() => { cleanup(); vi.clearAllMocks(); });

async function pickSubject() {
  render(<CreaAvvisoPage />);
  fireEvent.change(screen.getByPlaceholderText("Almeno 3 caratteri"), { target: { value: "ros" } });
  fireEvent.click(await screen.findByRole("button", { name: "Seleziona Rossi Mario" }));
  await screen.findByText(/si può procedere/);
}

async function openParcels() {
  await pickSubject();
  const tab = screen.getByRole("tab", { name: "3. Particelle" });
  await waitFor(() => expect(tab).toBeEnabled());
  fireEvent.click(tab);
  const form = screen.getByRole("form", { name: "Cerca particelle" });
  fireEvent.change(within(form).getByLabelText("Comune"), { target: { value: "Arborea" } });
  fireEvent.change(within(form).getByLabelText("Foglio"), { target: { value: "5" } });
  fireEvent.submit(form);
  await screen.findByRole("table", { name: "Particelle trovate" });
}

async function openSummary() {
  await openParcels();
  fireEvent.click(screen.getByRole("button", { name: "Aggiungi 5/10" }));
  await screen.findByRole("table", { name: "Calcolo importi" });
  fireEvent.click(screen.getByRole("tab", { name: "4. Riepilogo" }));
  await screen.findByRole("region", { name: "Riepilogo" });
}

describe("access", () => {
  it("waits for the session, refuses users without the section and marks read-only users", async () => {
    session.mockReturnValue({ status: "loading", token: null, grantedSectionKeys: [] });
    const view = render(<CreaAvvisoPage />);
    expect(screen.getByRole("status")).toHaveTextContent("Verifica accesso");
    grant();
    view.rerender(<CreaAvvisoPage />);
    expect(screen.getByRole("alert")).toHaveTextContent("non autorizzato");
    cleanup();
    grant("view");
    reads["/bozze?status=draft"] = [SUMMARY];
    reads["/aliquote"] = [];
    await pickSubject();
    expect(screen.getByText("Sola consultazione")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Nuova anagrafica" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Scarta/ })).toBeNull();
    expect(await screen.findByText(/non configurate/)).toBeInTheDocument();
    expect(screen.queryByRole("form", { name: `Aliquote ${YEAR}` })).toBeNull();
    expect(screen.getByRole("tab", { name: "3. Particelle" })).toBeDisabled();
  });
});

describe("contribuente", () => {
  it("reports empty and failed searches", async () => {
    reads["/soggetti?q=zzz"] = [];
    reads["/soggetti?q=err"] = new Error("Ricerca fallita");
    render(<CreaAvvisoPage />);
    expect(await screen.findByText("Nessuna bozza aperta.")).toBeInTheDocument();
    const input = screen.getByPlaceholderText("Almeno 3 caratteri");
    fireEvent.change(input, { target: { value: "zzz" } });
    expect(await screen.findByText("Nessuna anagrafica trovata.")).toBeInTheDocument();
    fireEvent.change(input, { target: { value: "err" } });
    expect(await screen.findByText("Ricerca fallita")).toBeInTheDocument();
  });

  it("completes a subject without codes before going on", async () => {
    const unknown = { ...SUBJECT, subject_id: "s9", subject_type: "unknown", codice_fiscale: null, display_name: "MURA LUIGI", indirizzo: null, comune: null, cap: null };
    reads["/soggetti?q=mura"] = [unknown];
    reads["/soggetti/s9/anagrafica"] = { subject_id: "s9", subject_type: "person", type_locked: false, cognome: "MURA", nome: "LUIGI", codice_fiscale: null, indirizzo: "VIA PARDU NOU POD. 72", comune: "SOLARUSSA", cap: "09077" };
    sends["PUT /soggetti/s9"] = SUBJECT;
    render(<CreaAvvisoPage />);
    fireEvent.change(screen.getByPlaceholderText("Almeno 3 caratteri"), { target: { value: "mura" } });
    expect(await screen.findByText("Da completare: codice fiscale o partita IVA, indirizzo, comune, CAP")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Completa MURA LUIGI" }));
    const form = await screen.findByRole("form", { name: "Completa anagrafica" });
    expect(within(form).getByLabelText("Cognome")).toHaveValue("MURA");
    expect(within(form).getByLabelText("Indirizzo")).toHaveValue("VIA PARDU NOU POD. 72");
    expect(screen.queryByRole("button", { name: "Continua senza completare" })).toBeNull();
    expect(within(form).getByLabelText("Società o ente")).toBeEnabled();
    fireEvent.click(within(form).getByRole("button", { name: "Annulla" }));
    fireEvent.change(screen.getByPlaceholderText("Almeno 3 caratteri"), { target: { value: "mura" } });
    fireEvent.click(await screen.findByRole("button", { name: "Completa MURA LUIGI" }));
    const again = await screen.findByRole("form", { name: "Completa anagrafica" });
    fireEvent.change(within(again).getByLabelText("Codice fiscale"), { target: { value: "RSSMRA80A01H501U" } });
    fireEvent.submit(again);
    await waitFor(() => expect(api.sendCreaAvviso).toHaveBeenCalledWith("token", "PUT", "/soggetti/s9", {
      subject_type: "person", cognome: "MURA", nome: "LUIGI", codice_fiscale: "RSSMRA80A01H501U", indirizzo: "VIA PARDU NOU POD. 72", comune: "SOLARUSSA", cap: "09077",
    }));
    expect(await screen.findByText(/si può procedere/)).toBeInTheDocument();
  });

  it("lets the operator go on when only the address is missing, or when the detail fails", async () => {
    reads["/soggetti/s2/anagrafica"] = { subject_id: "s2", subject_type: "company", type_locked: true, ragione_sociale: "Acme Srl", partita_iva: "01234567890" };
    reads[`/soggetti/s2/verifica?anno=${YEAR}`] = { ...OK_CHECK, codice_fiscale: "01234567890" };
    render(<CreaAvvisoPage />);
    const search = async () => {
      fireEvent.change(screen.getByPlaceholderText("Almeno 3 caratteri"), { target: { value: "ros" } });
      fireEvent.click(await screen.findByRole("button", { name: "Completa Acme Srl" }));
    };
    await search();
    const form = await screen.findByRole("form", { name: "Completa anagrafica" });
    expect(within(form).getByLabelText("Persona fisica")).toBeDisabled();
    fireEvent.click(within(form).getByRole("button", { name: "Annulla" }));
    reads["/soggetti/s2/anagrafica"] = new Error("Dettaglio non disponibile");
    await search();
    expect(await screen.findByText("Dettaglio non disponibile")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Torna alla ricerca" }));
    await search();
    fireEvent.click(await screen.findByRole("button", { name: "Continua senza completare" }));
    expect(await screen.findByText(/si può procedere/)).toBeInTheDocument();
    expect(api.sendCreaAvviso).not.toHaveBeenCalled();
  });

  it("creates a person and a company", async () => {
    render(<CreaAvvisoPage />);
    fireEvent.click(screen.getByRole("button", { name: "Nuova anagrafica" }));
    const form = screen.getByRole("form", { name: "Nuova anagrafica" });
    fireEvent.change(within(form).getByLabelText("Cognome"), { target: { value: "Rossi" } });
    fireEvent.change(within(form).getByLabelText("Nome"), { target: { value: "Mario" } });
    fireEvent.change(within(form).getByLabelText("Codice fiscale"), { target: { value: "RSSMRA80A01H501U" } });
    fireEvent.submit(form);
    await waitFor(() => expect(api.sendCreaAvviso).toHaveBeenCalledWith("token", "POST", "/soggetti", { subject_type: "person", cognome: "Rossi", nome: "Mario", codice_fiscale: "RSSMRA80A01H501U" }));
    expect(await screen.findByRole("region", { name: "Anno tributario" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "1. Contribuente" }));
    expect(screen.getByText(/Selezionato:/)).toHaveTextContent("Rossi Mario (RSSMRA80A01H501U)");
    fireEvent.click(screen.getByRole("button", { name: "Nuova anagrafica" }));
    fireEvent.click(screen.getByLabelText("Società o ente"));
    const company = screen.getByRole("form", { name: "Nuova anagrafica" });
    expect(within(company).getByLabelText("Codice fiscale (facoltativo)")).not.toBeRequired();
    fireEvent.click(within(company).getByLabelText("Persona fisica"));
    fireEvent.click(within(company).getByRole("button", { name: "Annulla" }));
    expect(screen.queryByRole("form", { name: "Nuova anagrafica" })).toBeNull();
  });

  it("offers the existing subject on a duplicate", async () => {
    render(<CreaAvvisoPage />);
    fireEvent.click(screen.getByRole("button", { name: "Nuova anagrafica" }));
    fireEvent.click(screen.getByLabelText("Società o ente"));
    const form = screen.getByRole("form", { name: "Nuova anagrafica" });
    fireEvent.change(within(form).getByLabelText("Ragione sociale"), { target: { value: "Acme" } });
    fireEvent.change(within(form).getByLabelText("Partita IVA"), { target: { value: "01234567890" } });
    sends["POST /soggetti"] = new Error("Dati non validi");
    fireEvent.submit(form);
    expect(await within(form).findByText("Dati non validi")).toBeInTheDocument();
    expect(within(form).queryByRole("button", { name: /esistente/ })).toBeNull();
    sends["POST /soggetti"] = new ApiError("Anagrafica già presente", { message: "Anagrafica già presente", detail: { subject_id: "s2" } }, 409);
    reads["/soggetti?q=01234567890"] = new Error("Rete assente");
    fireEvent.submit(form);
    const use = await within(form).findByRole("button", { name: "Usa l'anagrafica esistente" });
    fireEvent.click(use);
    expect(await within(form).findByText("Rete assente")).toBeInTheDocument();
    reads["/soggetti?q=01234567890"] = [SUBJECT];
    fireEvent.click(use);
    expect(await within(form).findByText(/non trovata/)).toBeInTheDocument();
    reads["/soggetti?q=01234567890"] = [COMPANY];
    reads[`/soggetti/s2/verifica?anno=${YEAR}`] = { ...OK_CHECK, codice_fiscale: "01234567890" };
    fireEvent.click(use);
    expect(await screen.findByRole("region", { name: "Anno tributario" })).toBeInTheDocument();
  });

  it("falls back to an empty code when the duplicate has none", async () => {
    render(<CreaAvvisoPage />);
    fireEvent.click(screen.getByRole("button", { name: "Nuova anagrafica" }));
    const form = screen.getByRole("form", { name: "Nuova anagrafica" });
    for (const label of ["Cognome", "Nome", "Codice fiscale"]) within(form).getByLabelText(label).removeAttribute("required");
    sends["POST /soggetti"] = new ApiError("Duplicato", { subject_id: "s1" }, 409);
    reads["/soggetti?q="] = [SUBJECT];
    fireEvent.submit(form);
    fireEvent.click(await within(form).findByRole("button", { name: "Usa l'anagrafica esistente" }));
    expect(await screen.findByRole("region", { name: "Anno tributario" })).toBeInTheDocument();
  });
});

describe("anno", () => {
  it("blocks a year with an avviso and checks another year", async () => {
    const next = YEAR - 1;
    reads[`/soggetti/s1/verifica?anno=${next}`] = { ...OK_CHECK, anno_tributario: next, allowed: false, issues: [
      { code: "avviso_esistente", message: "Avviso già emesso", avviso_id: "a5", codice_cnc: "CNC5" },
      { code: "avviso_incass_esistente", message: "Avviso inCASS", avviso_id: "a6", codice_cnc: null },
      { code: "bozza_esistente", message: "Bozza aperta", draft_id: "d9" },
    ] };
    await pickSubject();
    expect(screen.getByText(/Aliquote \d{4}: 0648/)).toHaveTextContent("0,003042");
    const input = screen.getByLabelText("Anno");
    fireEvent.change(input, { target: { value: "19" } });
    expect(screen.getByText(/Indicare un anno/)).toBeInTheDocument();
    fireEvent.change(input, { target: { value: String(next) } });
    const alert = await screen.findByText(/Non è possibile creare/);
    const box = alert.parentElement as HTMLElement;
    expect(within(box).getByRole("link", { name: /CNC5/ })).toHaveAttribute("href", "/ruolo/avvisi/a5");
    expect(within(box).getByText(/Bozza aperta/)).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "3. Particelle" })).toBeDisabled();
  });

  it("shows check and rate errors", async () => {
    reads[`/soggetti/s1/verifica?anno=${YEAR}`] = new Error("Verifica non riuscita");
    reads["/aliquote"] = new Error("Aliquote non leggibili");
    render(<CreaAvvisoPage />);
    fireEvent.change(screen.getByPlaceholderText("Almeno 3 caratteri"), { target: { value: "ros" } });
    fireEvent.click(await screen.findByRole("button", { name: "Seleziona Rossi Mario" }));
    expect(await screen.findByText("Verifica non riuscita")).toBeInTheDocument();
    expect(await screen.findByText("Aliquote non leggibili")).toBeInTheDocument();
  });

  it("waits for the rates before showing them", async () => {
    reads["/aliquote"] = () => new Promise(() => undefined);
    await pickSubject();
    expect(screen.queryByText(/Aliquote/)).toBeNull();
  });

  it("lets an administrator set the missing rates", async () => {
    let rates: unknown[] = [];
    reads["/aliquote"] = () => rates;
    reads[`/soggetti/s1/verifica?anno=${YEAR}`] = () => new Promise(() => undefined);
    render(<CreaAvvisoPage />);
    fireEvent.change(screen.getByPlaceholderText("Almeno 3 caratteri"), { target: { value: "ros" } });
    fireEvent.click(await screen.findByRole("button", { name: "Seleziona Rossi Mario" }));
    expect(screen.getByText("Verifica in corso...")).toBeInTheDocument();
    const form = await screen.findByRole("form", { name: `Aliquote ${YEAR}` });
    fireEvent.change(within(form).getByLabelText("Aliquota 0648"), { target: { value: "0,003" } });
    fireEvent.change(within(form).getByLabelText("Aliquota 0985"), { target: { value: "0,002" } });
    fireEvent.change(within(form).getByLabelText("Costo 0668 €/ha (facoltativo)"), { target: { value: "40,5" } });
    sends[`PUT /aliquote/${YEAR}`] = new Error("Aliquota non valida");
    fireEvent.submit(form);
    expect(await within(form).findByText("Aliquota non valida")).toBeInTheDocument();
    sends[`PUT /aliquote/${YEAR}`] = RATE;
    rates = [{ ...RATE, notes: null }];
    fireEvent.submit(form);
    await waitFor(() => expect(api.sendCreaAvviso).toHaveBeenLastCalledWith("token", "PUT", `/aliquote/${YEAR}`, { aliquota_0648: "0.003", aliquota_0985: "0.002", costo_0668: "40.5", notes: null }));
    expect(await screen.findByText(/Aliquote \d{4}: 0648/)).toHaveTextContent("0668 irrigazione 40,743 €/ha");
  });

  it("asks only for the 0985 of a year that misses it", async () => {
    reads["/aliquote"] = [{ ...RATE, aliquota_0648: "0.00606049", aliquota_0985: null, notes: "Dal ruolo" }];
    await pickSubject();
    expect(await screen.findByText(/Aliquota 0985 del \d{4} non configurata/)).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "3. Particelle" })).toBeDisabled();
    const form = screen.getByRole("form", { name: `Aliquote ${YEAR}` });
    expect(within(form).queryByLabelText("Aliquota 0648")).toBeNull();
    fireEvent.change(within(form).getByLabelText("Aliquota 0985"), { target: { value: "0,0017" } });
    sends[`PUT /aliquote/${YEAR}`] = RATE;
    fireEvent.submit(form);
    await waitFor(() => expect(api.sendCreaAvviso).toHaveBeenLastCalledWith("token", "PUT", `/aliquote/${YEAR}`, { aliquota_0648: "0.00606049", aliquota_0985: "0.0017", costo_0668: null, notes: "Dal ruolo" }));
  });
});

describe("particelle", () => {
  it("lists parcels with availability and calculates the selected lines", async () => {
    await openParcels();
    const table = screen.getByRole("table", { name: "Particelle trovate" });
    expect(within(table).getByText("Particella intera già a ruolo: avviso CNC9 (Bianchi BNCLGU)")).toBeInTheDocument();
    expect(within(table).getByText("Un subalterno è già a ruolo: avviso CNC9")).toBeInTheDocument();
    expect(within(table).getByText(/^Già a ruolo/)).toBeInTheDocument();
    expect(within(table).getByText("Non disponibile")).toBeInTheDocument();
    expect(within(table).getAllByText(/esente 0648/)).toHaveLength(2);
    expect(within(table).getByRole("button", { name: "Aggiungi 5/12/1" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Aggiungi 5/11/2" }));
    expect(screen.getByRole("button", { name: "Aggiunta" })).toBeDisabled();
    expect(screen.getByText("Completa le particelle per vedere il calcolo.")).toBeInTheDocument();
    const label = "Comune n.d. — fg. 5 part. 11 sub 2";
    expect(within(table).getByText("Senza utenza: indice 0,6 dal distretto")).toBeInTheDocument();
    expect(within(table).getByText("Senza utenza: distretto da indicare")).toBeInTheDocument();
    const district = screen.getByLabelText(`Distretto irriguo ${label}`);
    expect(within(district).getAllByRole("option").map((option) => option.textContent)).toEqual(["Scegli il distretto", "08 Zinnigas (Canaletta)", "09 (Bassa pressione)"]);
    fireEvent.change(district, { target: { value: "08" } });
    expect(screen.queryByLabelText(`Seconda coltura ${label}`)).toBeNull();
    fireEvent.change(screen.getByLabelText(`Coltura irrigata (0668) ${label}`), { target: { value: "MAIS" } });
    fireEvent.click(screen.getByLabelText(`Seconda coltura ${label}`));
    fireEvent.change(screen.getByLabelText(`Superficie irrigata mq, se diversa ${label}`), { target: { value: "1.500" } });
    expect(screen.getByText(/Indicare la superficie irrigabile/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(`Superficie irrigabile mq ${label}`), { target: { value: "2500" } });
    fireEvent.click(screen.getByRole("button", { name: "Aggiungi 5/10" }));
    const line = "Arborea — fg. 5 part. 10";
    expect(screen.getByText("Distretto 8 dall'utenza irrigua dell'anno, indice 1.")).toBeInTheDocument();
    for (const name of ["Correzione 0648", "Correzione 0985", "Correzione 0668"]) fireEvent.change(screen.getByLabelText(`${name} ${line}`), { target: { value: "3" } });
    expect(screen.getByText(/richiedono una motivazione/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(`Motivazione ${line}`), { target: { value: "rettifica" } });
    expect(await screen.findByText("Calcolo in corso...")).toBeInTheDocument();
    const result = await screen.findByRole("table", { name: "Calcolo importi" });
    expect(within(result).getAllByText("oggi 35").length).toBeGreaterThan(0);
    expect(within(result).getByText("Partita P001 — Arborea")).toBeInTheDocument();
    expect(within(result).getAllByText("(operatore)", { exact: false })).toHaveLength(2);
    expect(within(result).getAllByText(/calc\. 2,74/)).toHaveLength(2);
    expect(within(result).getByText(/MAIS, seconda coltura: 900 mq irrigati a 46,08/)).toBeInTheDocument();
    expect(within(result).getByText("MAIS: 900 mq irrigati")).toBeInTheDocument();
    expect(screen.getByText("6,90 €")).toBeInTheDocument();
    const body = JSON.parse(JSON.stringify(api.sendCreaAvviso.mock.calls.at(-1)?.[3]));
    expect(body.lines).toEqual([
      { cat_particella_id: "p2", distretto: "08", sup_irrigabile_mq: "2500", coltura: "MAIS", seconda_coltura: true, sup_irrigata_mq: "1500", override_0648: null, override_0985: null, importo_0668: null, motivazione: null },
      { cat_particella_id: "p1", distretto: null, sup_irrigabile_mq: null, coltura: null, seconda_coltura: false, sup_irrigata_mq: null, override_0648: "3", override_0985: "3", importo_0668: "3", motivazione: "rettifica" },
    ]);
    fireEvent.click(screen.getByRole("button", { name: `Rimuovi ${label}` }));
    expect(screen.queryByRole("article", { name: label })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: `Rimuovi ${line}` }));
    expect(screen.getByText("Nessuna particella selezionata.")).toBeInTheDocument();
  });

  it("reports search and calculation errors", async () => {
    reads[`/particelle?anno=${YEAR}&comune=Arborea&foglio=5&particella=99`] = [];
    reads[`/particelle?anno=${YEAR}&comune=Arborea&foglio=6`] = new Error("Comune sconosciuto");
    sends["POST /calcolo"] = new ApiError("Particella già a ruolo", { message: "Particella già a ruolo" }, 409);
    await openParcels();
    fireEvent.click(screen.getByRole("button", { name: "Aggiungi 5/10" }));
    expect(await screen.findByText("Particella già a ruolo")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "4. Riepilogo" })).toBeDisabled();
    const form = screen.getByRole("form", { name: "Cerca particelle" });
    fireEvent.change(within(form).getByLabelText("Particella"), { target: { value: "99" } });
    fireEvent.submit(form);
    expect(await screen.findByText("Nessuna particella trovata.")).toBeInTheDocument();
    fireEvent.change(within(form).getByLabelText("Particella"), { target: { value: "" } });
    fireEvent.change(within(form).getByLabelText("Foglio"), { target: { value: "6" } });
    fireEvent.submit(form);
    expect(await screen.findByText("Comune sconosciuto")).toBeInTheDocument();
  });
});

describe("riepilogo", () => {
  it("saves, confirms and downloads the avviso", async () => {
    await openSummary();
    const summary = screen.getByRole("region", { name: "Riepilogo" });
    expect(within(summary).getByText("Rossi Mario (RSSMRA80A01H501U)")).toBeInTheDocument();
    sends["POST /bozze"] = new Error("Salvataggio negato");
    fireEvent.click(within(summary).getByRole("button", { name: "Salva bozza" }));
    expect(await within(summary).findByText("Salvataggio negato")).toBeInTheDocument();
    sends["POST /bozze"] = SAVED;
    fireEvent.click(within(summary).getByRole("button", { name: "Salva bozza" }));
    expect(await within(summary).findByText("Bozza salvata.")).toBeInTheDocument();
    fireEvent.click(within(summary).getByRole("button", { name: "Salva bozza" }));
    await waitFor(() => expect(api.sendCreaAvviso).toHaveBeenLastCalledWith("token", "PUT", "/bozze/d1", expect.objectContaining({ subject_id: "s1" })));
    fireEvent.click(within(summary).getByRole("button", { name: "Conferma ed emetti" }));
    const dialog = screen.getByRole("dialog", { name: "Conferma emissione" });
    expect(dialog).toHaveTextContent("assegna il numero avviso");
    fireEvent.click(within(dialog).getByRole("button", { name: "Annulla" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(within(summary).getByRole("button", { name: "Conferma ed emetti" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Emetti l'avviso" }));
    const done = await screen.findByRole("region", { name: "Avviso emesso" });
    expect(api.sendCreaAvviso).toHaveBeenCalledWith("token", "POST", "/bozze/d1/conferma");
    expect(done).toHaveTextContent("Avviso n. 2026000123 (CNC CNC1)");
    expect(within(done).getByRole("link", { name: "Apri l'avviso" })).toHaveAttribute("href", "/ruolo/avvisi/a1");
    fireEvent.click(within(done).getByRole("button", { name: "Scarica PDF" }));
    expect(api.downloadCreaAvvisoDocument).toHaveBeenCalledWith("token", "d1", "avviso-2026000123.pdf");
    api.downloadCreaAvvisoDocument.mockRejectedValueOnce(new Error("PDF non pronto"));
    fireEvent.click(within(done).getByRole("button", { name: "Scarica PDF" }));
    expect(await within(done).findByText("PDF non pronto")).toBeInTheDocument();
    fireEvent.click(within(done).getByRole("button", { name: "Crea un altro avviso" }));
    expect(screen.getByRole("region", { name: "Contribuente" })).toBeInTheDocument();
  });

  it("shows a confirmed avviso without document and link", async () => {
    sends["POST /bozze/d1/conferma"] = { ...CONFIRMED, notice_number: null, codice_cnc: null, avviso_id: null, document_available: false };
    await openSummary();
    fireEvent.click(screen.getByRole("button", { name: "Conferma ed emetti" }));
    fireEvent.click(screen.getByRole("button", { name: "Emetti l'avviso" }));
    const done = await screen.findByRole("region", { name: "Avviso emesso" });
    expect(done).toHaveTextContent("Avviso n. — (CNC —)");
    expect(within(done).queryByRole("button", { name: "Scarica PDF" })).toBeNull();
    expect(within(done).queryByRole("link")).toBeNull();
  });

  it("keeps the summary read-only without the manage section", async () => {
    grant("view");
    await openSummary();
    expect(screen.getByText(/Consultazione:/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Salva bozza" })).toBeNull();
  });
});

describe("bozze", () => {
  it("resumes and discards drafts", async () => {
    reads["/bozze?status=draft"] = [SUMMARY, { ...SUMMARY, id: "d8", display_name: "Acme Srl" }];
    reads["/bozze/d8"] = new Error("Bozza non trovata");
    reads["/bozze/d7"] = { ...SAVED, id: "d7" };
    reads[`/soggetti/s1/verifica?anno=${YEAR}`] = { ...OK_CHECK, allowed: false, issues: [{ code: "bozza_esistente", message: "Bozza aperta", draft_id: "d7" }] };
    sends["PUT /bozze/d7"] = { ...SAVED, id: "d7" };
    render(<CreaAvvisoPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Riprendi Acme Srl" }));
    expect(await screen.findByText("Bozza non trovata")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Riprendi Rossi Mario" }));
    const summary = await screen.findByRole("region", { name: "Riepilogo" });
    fireEvent.click(within(summary).getByRole("button", { name: "Salva bozza" }));
    await waitFor(() => expect(api.sendCreaAvviso).toHaveBeenLastCalledWith("token", "PUT", "/bozze/d7", expect.anything()));
    fireEvent.click(screen.getByRole("tab", { name: "2. Anno" }));
    expect(screen.getByText(/si può procedere/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Scarta Acme Srl" }));
    sends["DELETE /bozze/d8"] = new Error("Non eliminabile");
    fireEvent.click(screen.getByRole("button", { name: "Conferma scarto" }));
    expect(await screen.findByText("Non eliminabile")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Scarta Rossi Mario" }));
    reads["/bozze?status=draft"] = [];
    fireEvent.click(screen.getByRole("button", { name: "Conferma scarto" }));
    expect(await screen.findByText("Nessuna bozza aperta.")).toBeInTheDocument();
    expect(api.sendCreaAvviso).toHaveBeenCalledWith("token", "DELETE", "/bozze/d7");
    expect(screen.getByText(/Non è possibile creare/)).toBeInTheDocument();
  });

  it("shows a drafts loading error", async () => {
    reads["/bozze?status=draft"] = new Error("Bozze non disponibili");
    render(<CreaAvvisoPage />);
    expect(await screen.findByText("Bozze non disponibili")).toBeInTheDocument();
  });
});

describe("righe senza superficie", () => {
  it("asks only the surface when the district is known", async () => {
    const { LinesPanel, NO_OPTIONS } = await import("@/components/ruolo/crea-avviso/lines-panel");
    const line = { id: "p9", label: "Riga p9", districtNote: "Distretto 8.", needsDistrict: false, distrettiRuolo: [], annoRuolo: null, distretto: "", needsSurface: true, superficie: "", coltura: "", secondaColtura: false, supIrrigata: "", override0648: "", override0985: "", importo0668: "", motivazione: "" };
    const onUpdate = vi.fn();
    render(<LinesPanel lines={[line]} options={NO_OPTIONS} preview={{ preview: null, error: null, pending: false }} onRemove={vi.fn()} onUpdate={onUpdate} />);
    expect(screen.getByText("Distretto 8.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Superficie irrigabile mq Riga p9"), { target: { value: "300" } });
    expect(onUpdate).toHaveBeenCalledWith("p9", { superficie: "300" });
  });

  it("offers only the districts of that ruolo when they are several", async () => {
    const { LinesPanel } = await import("@/components/ruolo/crea-avviso/lines-panel");
    const line = { id: "p9", label: "Riga p9", districtNote: "", needsDistrict: true, distrettiRuolo: ["09"], annoRuolo: 2022, distretto: "", needsSurface: false, superficie: "", coltura: "", secondaColtura: false, supIrrigata: "", override0648: "", override0985: "", importo0668: "", motivazione: "" };
    render(<LinesPanel lines={[line]} options={OPTIONS} preview={{ preview: null, error: null, pending: false }} onRemove={vi.fn()} onUpdate={vi.fn()} />);
    expect(within(screen.getByLabelText("Distretto irriguo Riga p9")).getAllByRole("option").map((option) => option.textContent)).toEqual(["Scegli il distretto", "09 (Bassa pressione)"]);
  });
});
