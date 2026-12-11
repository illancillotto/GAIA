import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import PratichePage from "@/app/ruolo/pratiche/page";
import { oggi } from "@/components/ruolo/pratiche/editor";

const api = vi.hoisted(() => ({ readPratiche: vi.fn(), sendPratiche: vi.fn(), downloadDocumento: vi.fn() }));
const avvisoApi = vi.hoisted(() => ({ readCreaAvviso: vi.fn(), sendCreaAvviso: vi.fn(), downloadCreaAvvisoDocument: vi.fn() }));
const session = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ruolo-pratiche-api", () => api);
vi.mock("@/lib/ruolo-crea-avviso-api", () => avvisoApi);
vi.mock("@/lib/use-session-bootstrap", () => ({ useSessionBootstrap: session }));
vi.mock("@/components/ruolo/module-page", () => ({ RuoloModulePage: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));

const CF = "RSSMRA80A01H501U";
const NUMERO = "020220000000017";
const SUBJECT = { subject_id: "s1", subject_type: "person", codice_fiscale: CF, partita_iva: null, display_name: "Prova Persona", indirizzo: null, comune: null, cap: null };
const AVVISO = {
  avviso_id: "a1", numero: NUMERO, subject_id: "s1", ruolo: "2022", tipo: "ruolo", data_scadenza: "2023-06-30", carico: "150.00", sgravio: "0", riscosso: "10",
  rateizzato: "0", annullato: "0", residuo: "140.00", rimborso_presente: true, carichi: { "648": "120.00", "985": "30.00" }, sgravi: {},
};
const ACCORPATO = { ...AVVISO, avviso_id: "a3", numero: "025250000000011", ruolo: "2525", tipo: "bollettino", riscosso: "5", rimborso_presente: false, residuo: "0", data_scadenza: null, carichi: null };
const RIGA = { ruolo: "2022", tipo: "ruolo", tasso: "0.05", inizio: "2024-02-01", fine: "2026-10-28", residui: { "648": "120", "668": "0", "985": "30" }, maggiorazione: "9", interessi: "20", totale: "179" };
const RATA = { numero: 1, scadenza: "2026-11-30", capitale: "89", interessi: "1", spese: "2.5", rata: "92.5", residuo: "90" };
const RISULTATO = {
  euribor_calcolo: { valore: "0.02618", data: "2026-10-28", fonte: "automatico" },
  righe: [RIGA, { ...RIGA, ruolo: "AdE-R", tasso: "0" }],
  bollettino: [{ codice: "648", voce: "Manutenzione", importo: "120" }],
  totale: "179.00",
  rateizzazione: { max_rate: 2, n_rate: 2, tasso: "0.05118", rata_con_spese: "92.50", totale: "185.00", piano: [RATA] },
  avvisi: ["Aggiornare la serie Euribor."],
};
const CALCOLO = { parametri_id: "v1", valido_dal: "2026-01-01", risultato: RISULTATO };
const OPZIONI = { applica_maggiorazione: true, interessi: true, acconto_su: ["648"], selezionata: true, data_inizio: null, data_fine: null, notifica: "PEC" };
const IMPORTI = { carichi: {}, sgravi: {}, rimborso: "0", oneri: "0" };
const BOZZA = {
  id: "p1", subject_id: "s1", codice_fiscale: CF, intestatario: "Prova Persona", stato: "bozza", origine: "gaia", data_calcolo: "2026-10-28",
  metodo_interessi: "ufficio_tributi", totale: "179.00", n_rate: 2, totale_rateizzato: "185.00", versione: 4, updated_at: "2026-12-11T10:00:00Z",
  righe: [
    { avviso_id: "a1", numero_avviso: NUMERO, ruolo: "2022", tipo: "ruolo", opzioni: OPZIONI, importi: IMPORTI, importi_manuali: false, motivo: null },
    { avviso_id: null, numero_avviso: null, ruolo: "AdE-R", tipo: "ader", opzioni: { ...OPZIONI, notifica: null }, importi: IMPORTI, importi_manuali: true, motivo: "cartella" },
  ],
  input_json: {
    data_calcolo: "2026-10-28", metodo_interessi: "ufficio_tributi", euribor_manuale: null, acconto_importo: "0", acconto_data: null, spese_notifica: "0",
    spese_postali: "0", n_rate: 2, data_prima_rata: null, spese_rata: null, escludi_interessi_rate: false,
  },
  istanza_json: null, risultato_json: RISULTATO, note: "nota", motivo_annullamento: null,
};
const IMPORTATA = {
  ...BOZZA, id: "p2", intestatario: "Altra Persona", stato: "confermata", origine: "registro_app", note: null,
  righe: [{ ...BOZZA.righe[0], avviso_id: null, numero_avviso: "020180000000015", ruolo: "2018" }],
  risultato_json: { totale: "179.00", n_rate: 2, rata: "92.50", bollettino: {} },
};
const VIGENTI = {
  versione: {
    valido_dal: "2026-01-01", note: null,
    config: { spread_pre: "0.035", spread_post: "0.025", primo_ruolo_ridotto: 2024, spread_rate: "0.025", spese_rata: "2.5", ruoli: [{ ruolo: "2022", scadenza: "2024-02-01", maggiorazione: "0.06", interessi: true }, { ruolo: "AdE-R", scadenza: null, maggiorazione: "0", interessi: false }] },
  },
  tassi_regole_gaia: { "2022": "0.06" },
};

let reads: Record<string, unknown>;
let sends: Record<string, unknown>;

function grant(...keys: string[]) {
  session.mockReturnValue({ status: "ready", token: "token", grantedSectionKeys: keys.map((key) => `ruolo.tributi.${key}`) });
}

function reply(table: Record<string, unknown>, key: string) {
  const value = table[key];
  return value instanceof Error ? Promise.reject(value) : Promise.resolve(value);
}

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const bodyOf = (key: string) => api.sendPratiche.mock.calls.filter(([, method, path]) => `${method} ${path}` === key).at(-1)?.[3];

beforeEach(() => {
  grant("view", "manage_status", "admin");
  reads = {
    "": [BOZZA, { ...IMPORTATA, n_rate: 0, totale_rateizzato: null }], "/p1": BOZZA, "/p2": IMPORTATA, "/p1/eventi": [{ tipo: "creata", versione: 1, created_at: "2026-12-11T10:00:00Z" }], "/p2/eventi": [],
    "/avvisi?subject_id=s1": [AVVISO, ACCORPATO], "/parametri/vigenti": VIGENTI,
    "/euribor-3m": [{ data: "2026-10-27", valore: "0.0261", fonte: null }, { data: "2026-10-28", valore: "0.02618", fonte: "BCE" }],
  };
  sends = { "POST /calcolo": CALCOLO, "POST ": BOZZA, "PUT /p1": BOZZA, "POST /p1/conferma": BOZZA, "POST /p1/annulla": BOZZA, "POST /p2/annulla": IMPORTATA };
  api.readPratiche.mockImplementation((_token: string, path: string) => reply(reads, path));
  api.sendPratiche.mockImplementation((_token: string, method: string, path: string) => reply(sends, `${method} ${path}`));
  api.downloadDocumento.mockResolvedValue(undefined);
  avvisoApi.readCreaAvviso.mockResolvedValue([SUBJECT]);
});

afterEach(() => { cleanup(); vi.clearAllMocks(); });

async function apri(nome: string) {
  render(<PratichePage />);
  fireEvent.click(await screen.findByRole("button", { name: `Apri la pratica di ${nome}` }));
  await screen.findByRole("region", { name: "Storico" });
}

async function nuova() {
  render(<PratichePage />);
  fireEvent.click(screen.getByRole("tab", { name: "Nuova pratica" }));
  fireEvent.change(screen.getByPlaceholderText("Almeno 3 caratteri"), { target: { value: "prova" } });
  fireEvent.click(await screen.findByRole("button", { name: "Seleziona Prova Persona" }));
}

describe("access", () => {
  it("waits for the session, refuses users without the section and marks read-only users", async () => {
    session.mockReturnValue({ status: "loading", token: null, grantedSectionKeys: [] });
    const view = render(<PratichePage />);
    expect(screen.getByRole("status")).toHaveTextContent("Verifica accesso");
    grant();
    view.rerender(<PratichePage />);
    expect(screen.getByRole("alert")).toHaveTextContent("non autorizzato");
    cleanup();
    grant("view");
    await apri("Prova Persona");
    expect(screen.getByText("Sola consultazione")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Modifica" })).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "Parametri e import" }));
    await screen.findByRole("table", { name: "Parametri dei ruoli" });
    expect(screen.queryByRole("form")).toBeNull();
    expect(screen.queryByRole("region", { name: "Import delle pratiche dell'app" })).toBeNull();
  });
});

describe("list", () => {
  it("shows the saved pratiche and filters by code and state", async () => {
    reads[`?codice_fiscale=${CF}&stato=bozza`] = [];
    render(<PratichePage />);
    const table = await screen.findByRole("table", { name: "Pratiche" });
    expect(within(table).getByText("Dall'app dell'ufficio")).toBeInTheDocument();
    type("Codice fiscale o partita IVA", CF);
    type("Stato", "bozza");
    expect(await screen.findByText("Nessuna pratica trovata.")).toBeInTheDocument();
  });

  it("says when the list is cut and when it fails", async () => {
    reads[""] = Array.from({ length: 200 }, (_, index) => ({ ...BOZZA, id: `x${index}` }));
    render(<PratichePage />);
    expect(await screen.findByText(/200 pratiche più recenti/)).toBeInTheDocument();
    cleanup();
    reads[""] = new Error("Elenco non disponibile");
    render(<PratichePage />);
    expect(await screen.findByText("Elenco non disponibile")).toBeInTheDocument();
  });
});

describe("new pratica", () => {
  it("calculates the chosen notices and saves the draft", async () => {
    await nuova();
    expect(await screen.findByText(/Indica il pagamento come acconto/)).toBeInTheDocument();
    expect(screen.getByText(/inCASS segnala un rimborso/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Nuova anagrafica" })).toBeNull();
    expect(await screen.findByRole("table", { name: "Calcolo per avviso" })).toBeInTheDocument();
    expect(screen.getByText("Aggiornare la serie Euribor.")).toBeInTheDocument();
    expect(bodyOf("POST /calcolo")).toMatchObject({ data_calcolo: oggi(), righe: [{ avviso_id: "a1", importi: null }] });
    type("Numero di rate", "2");
    type("Formula degli interessi", "regole_gaia");
    fireEvent.click(screen.getByLabelText("Rate senza interessi"));
    type("Telefono", "0783 1");
    expect(screen.getByRole("button", { name: "Salva bozza" })).toBeDisabled();
    await waitFor(() => expect(screen.getByRole("button", { name: "Salva bozza" })).toBeEnabled());
    click("Salva bozza");
    await screen.findByRole("region", { name: "Storico" });
    expect(bodyOf("POST ")).toMatchObject({
      subject_id: "s1", istanza: { telefono: "0783 1" }, calcolo: { n_rate: 2, metodo_interessi: "regole_gaia", escludi_interessi_rate: true },
    });
  });

  it("edits amounts and options of a row and adds the AdE-R row", async () => {
    await nuova();
    const riga = within(await screen.findByRole("article", { name: `Ruolo 2022 · avviso ${NUMERO}` }));
    fireEvent.click(riga.getByLabelText("Correggi gli importi a mano"));
    fireEvent.change(riga.getByLabelText("Carico 648"), { target: { value: "100" } });
    fireEvent.change(riga.getByLabelText("Motivo"), { target: { value: "errore" } });
    fireEvent.click(riga.getByRole("button", { name: "Opzioni" }));
    fireEvent.click(riga.getByLabelText("Maggiorazione"));
    fireEvent.click(riga.getByLabelText("Interessi"));
    fireEvent.click(riga.getByLabelText("Acconto su 668"));
    fireEvent.change(riga.getByLabelText("Interessi dal"), { target: { value: "2024-01-01" } });
    fireEvent.change(riga.getByLabelText("Interessi al"), { target: { value: "2025-01-01" } });
    fireEvent.change(riga.getByLabelText("Data e modalità di notifica"), { target: { value: "PEC" } });
    await waitFor(() => expect(bodyOf("POST /calcolo")?.righe[0]).toMatchObject({
      motivo: "errore", importi: { carichi: { "648": "100" } }, applica_maggiorazione: false, interessi: false, acconto_su: ["648", "985"],
      data_inizio: "2024-01-01", data_fine: "2025-01-01", notifica: "PEC",
    }));
    fireEvent.click(riga.getByLabelText("Correggi gli importi a mano"));
    expect(riga.queryByLabelText("Motivo")).toBeNull();
    click("Aggiungi riga AdE-R");
    expect(screen.getByRole("article", { name: "Cartelle AdE-R" })).toBeInTheDocument();
    click("Togli riga AdE-R");
    expect(screen.queryByRole("article", { name: "Cartelle AdE-R" })).toBeNull();
  });

  it("asks to split an aggregated notice and reports what blocks the calculation", async () => {
    sends["POST /calcolo"] = new Error("Ripartisci fra i tributi");
    await nuova();
    const accorpato = within(await screen.findByRole("article", { name: /Ruolo 2525/ }));
    fireEvent.click(accorpato.getByRole("checkbox"));
    expect(accorpato.getByText(/ripartisci fra i tributi il carico/)).toBeInTheDocument();
    expect(accorpato.getByText(/L'acconto non vale per questi avvisi/)).toBeInTheDocument();
    fireEvent.click(accorpato.getByRole("button", { name: "Opzioni" }));
    expect(accorpato.queryByLabelText("Acconto su 648")).toBeNull();
    expect(await screen.findByText("Ripartisci fra i tributi")).toBeInTheDocument();
    type("Acconto (€)", "x");
    expect(screen.getByText("«Acconto» non è un importo valido.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Salva bozza" })).toBeDisabled();
  });

  it("handles a taxpayer without notices, a failed reading and a refused save", async () => {
    reads["/avvisi?subject_id=s1"] = [];
    await nuova();
    expect(await screen.findByText("GAIA non ha avvisi per questo contribuente.")).toBeInTheDocument();
    cleanup();
    reads["/avvisi?subject_id=s1"] = new Error("Avvisi non disponibili");
    await nuova();
    expect(await screen.findByText("Avvisi non disponibili")).toBeInTheDocument();
    cleanup();
    reads["/avvisi?subject_id=s1"] = [AVVISO];
    sends["POST "] = new Error("Indica il motivo");
    await nuova();
    await waitFor(() => expect(screen.getByRole("button", { name: "Salva bozza" })).toBeEnabled());
    click("Salva bozza");
    expect(await screen.findByText("Indica il motivo")).toBeInTheDocument();
  });

  it("lets read-only users calculate without saving", async () => {
    grant("view");
    await nuova();
    expect(await screen.findByRole("table", { name: "Calcolo per avviso" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Salva bozza" })).toBeNull();
  });
});

describe("saved pratica", () => {
  it("shows the calculation, prints the documents and confirms in two steps", async () => {
    await apri("Prova Persona");
    expect(screen.getByRole("table", { name: "Piano delle rate" })).toBeInTheDocument();
    expect(screen.getByText("Note: nota")).toBeInTheDocument();
    click("Istanza di rateizzazione");
    await waitFor(() => expect(api.downloadDocumento).toHaveBeenCalledWith("token", "p1", "istanza", `istanza_${CF}_2026-10-28.pdf`));
    click("Conferma pratica");
    expect(bodyOf("POST /p1/conferma")).toBeUndefined();
    click("Conferma: non si potrà più modificare");
    await waitFor(() => expect(bodyOf("POST /p1/conferma")).toEqual({ versione: 4 }));
    await waitFor(() => expect(api.readPratiche.mock.calls.filter(([, path]) => path === "/p1")).toHaveLength(2));
    click("Aggiorna");
    click("Torna all'elenco");
    expect(await screen.findByRole("table", { name: "Pratiche" })).toBeInTheDocument();
  });

  it("cancels with a reason and reports a refused command", async () => {
    sends["POST /p1/annulla"] = new Error("La pratica è stata modificata da un altro utente: ricaricala");
    await apri("Prova Persona");
    click("Annulla pratica");
    type("Motivo: Annulla pratica", "errore");
    click("Conferma annulla pratica");
    expect(await screen.findByText(/modificata da un altro utente/)).toBeInTheDocument();
    expect(bodyOf("POST /p1/annulla")).toEqual({ versione: 4, motivo: "errore" });
  });

  it("edits a draft and saves it with its version", async () => {
    await apri("Prova Persona");
    click("Modifica");
    await screen.findByRole("article", { name: "Cartelle AdE-R" });
    click("Chiudi senza salvare");
    click("Modifica");
    await waitFor(() => expect(screen.getByRole("button", { name: "Salva bozza" })).toBeEnabled());
    click("Salva bozza");
    await screen.findByRole("region", { name: "Storico" });
    expect(bodyOf("PUT /p1")).toMatchObject({ versione: 4, subject_id: "s1" });
  });

  it("warns about notices that moved to another taxpayer and about a failed reading", async () => {
    reads["/avvisi?subject_id=s1"] = [];
    await apri("Prova Persona");
    click("Modifica");
    expect(await screen.findByText(/GAIA non attribuisce più/)).toHaveTextContent(NUMERO);
    cleanup();
    reads["/avvisi?subject_id=s1"] = new Error("Avvisi non disponibili");
    await apri("Prova Persona");
    click("Modifica");
    expect(await screen.findByText("Avvisi non disponibili")).toBeInTheDocument();
  });

  it("shows only the totals of a pratica imported from the app", async () => {
    await apri("Altra Persona");
    expect(screen.getByText(/non ricalcolati da GAIA/)).toBeInTheDocument();
    expect(screen.getByText(/GAIA non lo ristampa/)).toBeInTheDocument();
    expect(screen.getByText("Non collegato a GAIA")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Modifica" })).toBeNull();
    click("Annulla pratica");
    type("Motivo: Annulla pratica", "doppia");
    click("Conferma annulla pratica");
    await waitFor(() => expect(bodyOf("POST /p2/annulla")).toEqual({ versione: 4, motivo: "doppia" }));
  });

  it("hides the commands that the state or the permissions exclude", async () => {
    grant("view", "manage_status");
    reads["/p2"] = { ...IMPORTATA, risultato_json: { ...IMPORTATA.risultato_json, n_rate: 0 } };
    await apri("Altra Persona");
    expect(screen.queryByRole("button", { name: "Annulla pratica" })).toBeNull();
    expect(screen.queryByText(/rate da/)).toBeNull();
    cleanup();
    const senzaRate = { ...RISULTATO, euribor_calcolo: { ...RISULTATO.euribor_calcolo, fonte: "manuale" }, rateizzazione: { ...RISULTATO.rateizzazione, max_rate: 0, piano: [] } };
    reads["/p1"] = { ...BOZZA, stato: "annullata", intestatario: null, codice_fiscale: null, motivo_annullamento: "errore", risultato_json: senzaRate };
    await apri("Prova Persona");
    expect(screen.getByText("Annullata: errore")).toBeInTheDocument();
    expect(screen.getByText(/sotto la soglia minima/)).toBeInTheDocument();
    expect(screen.getByText(/\(manuale\)/)).toBeInTheDocument();
    click("Riepilogo del calcolo");
    await waitFor(() => expect(api.downloadDocumento).toHaveBeenCalledWith("token", "p1", "riepilogo", "riepilogo_pratica_2026-10-28.pdf"));
    cleanup();
    reads["/p1"] = { ...BOZZA, risultato_json: { ...RISULTATO, euribor_calcolo: null } };
    await apri("Prova Persona");
    expect(screen.queryByText(/Euribor 3M alla data/)).toBeNull();
  });

  it("reports a pratica that cannot be read", async () => {
    reads["/p1"] = new Error("Pratica non trovata");
    render(<PratichePage />);
    fireEvent.click(await screen.findByRole("button", { name: "Apri la pratica di Prova Persona" }));
    expect(await screen.findByText("Pratica non trovata")).toBeInTheDocument();
  });
});

function file(nome: string, testo: string) {
  return Object.assign(new File([testo], nome), { text: () => Promise.resolve(testo) });
}

/** jsdom copies the files of a form into new objects without text(). */
function withFile(form: HTMLElement, name: string, value: File) {
  const read = FormData.prototype.get;
  vi.spyOn(FormData.prototype, "get").mockImplementation(function (this: FormData, key: string) { return key === name ? value : read.call(this, key); });
  fireEvent.submit(form);
}

describe("parameters and import", () => {
  async function scheda() {
    render(<PratichePage />);
    fireEvent.click(screen.getByRole("tab", { name: "Parametri e import" }));
    await screen.findByRole("region", { name: "Euribor 3 mesi" });
  }

  afterEach(() => { vi.restoreAllMocks(); });

  it("shows the current values and imports the files of the app", async () => {
    sends["POST /parametri/import-legacy"] = {};
    sends["POST /euribor-3m/import-legacy"] = { inseriti: 1, aggiornati: 0, invariati: 2, scartati: 0 };
    await scheda();
    expect(await screen.findByText(/Validi dal 01\/01\/2026/)).toBeInTheDocument();
    expect(within(await screen.findByRole("table", { name: "Ultimi valori Euribor" })).getAllByRole("row")[1]).toHaveTextContent("28/10/2026");
    type("Validi dal", "2026-01-01");
    withFile(screen.getByRole("form", { name: "Importa parametri" }), "file", file("parametri.json", "{\"config\":{\"base\":360}}"));
    await waitFor(() => expect(bodyOf("POST /parametri/import-legacy")).toEqual({ valido_dal: "2026-01-01", config: { base: 360 } }));
    vi.restoreAllMocks();
    withFile(screen.getByRole("form", { name: "Importa serie Euribor" }), "file", file("euribor_3m.js", "window.X = {\"serie\":[{}]};"));
    expect(await screen.findByText(/inseriti 1, aggiornati 0, invariati 2/)).toBeInTheDocument();
  });

  it("adds one Euribor value and refuses an unreadable one", async () => {
    sends["PUT /euribor-3m/2026-12-10"] = {};
    reads["/euribor-3m"] = [];
    await scheda();
    expect(await screen.findByText("La serie è vuota.")).toBeInTheDocument();
    const form = screen.getByRole("form", { name: "Aggiungi valore Euribor" });
    type("Data", "2026-12-10");
    type("Valore (%)", "abc");
    fireEvent.submit(form);
    expect(await screen.findByText(/non è una percentuale valida/)).toBeInTheDocument();
    type("Valore (%)", "2,618");
    fireEvent.submit(form);
    await waitFor(() => expect(bodyOf("PUT /euribor-3m/2026-12-10")).toEqual({ valore: "0.026180", fonte: null }));
    type("Fonte", "BCE");
    fireEvent.submit(form);
    await waitFor(() => expect(bodyOf("PUT /euribor-3m/2026-12-10")).toMatchObject({ fonte: "BCE" }));
  });

  it("imports the registry only after a trial on the same files", async () => {
    const pratiche = [
      { legacy_id: "1", esito: "importata", totale: "179", totale_ricalcolato: null, differenze: [{ ruolo: "2018", avviso: "020180000000015", motivo: "avviso_non_trovato" }, { ruolo: "2025", avviso: null, motivo: "altro" }] },
      { legacy_id: "2", esito: "doppione", totale: "179", totale_ricalcolato: "179", differenze: [] },
    ];
    sends["POST /import-registro"] = { prova: true, pratiche };
    await scheda();
    const input = screen.getByLabelText("File delle pratiche");
    expect(screen.getByRole("button", { name: "Prova senza salvare" })).toBeDisabled();
    fireEvent.change(input, { target: { files: [file("pratica_1.json", "{\"id\":\"1\",\"cf\":\"X\",\"pratica\":{}}")] } });
    expect(screen.queryByRole("button", { name: "Importa davvero" })).toBeNull();
    click("Prova senza salvare");
    expect(await screen.findByText("Prova: 1 pratiche su 2 si possono importare.")).toBeInTheDocument();
    expect(screen.getByText("2018 (020180000000015): avviso assente in GAIA; 2025: altro")).toBeInTheDocument();
    sends["POST /import-registro"] = { prova: false, pratiche };
    click("Importa davvero");
    expect(await screen.findByText("Importate 1 pratiche su 2.")).toBeInTheDocument();
    expect(bodyOf("POST /import-registro")).toMatchObject({ prova: false, pratiche: [{ id: "1" }] });
    fireEvent.change(input, { target: { files: null } });
    expect(screen.queryByText(/Importate 1/)).toBeNull();
  });
});
