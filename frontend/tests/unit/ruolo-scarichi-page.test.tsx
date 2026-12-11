import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import ScarichiPage from "@/app/ruolo/scarichi/page";
import { euro, message, statusLabel } from "@/components/ruolo/scarichi/shared";

const api = vi.hoisted(() => ({ readScarichi: vi.fn(), sendScarichi: vi.fn(), uploadScarichi: vi.fn(), downloadScarichi: vi.fn() }));
const session = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ruolo-scarichi-api", () => api);
vi.mock("@/lib/use-session-bootstrap", () => ({ useSessionBootstrap: session }));
vi.mock("@/components/ruolo/module-page", () => ({ RuoloModulePage: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));

const RUNS = [{ id: "r2", version: 2, status: "calculated", amount: "2000", allocated: "2000.01" }, { id: "r1", version: 1, status: "superseded", amount: "2000", allocated: "2000" }];
const YEAR = {
  year: 2024, closed: false, amount: "2000", amount_source: "Excel", act_reference: "Atto finto", notice_text: null, notice_text_ente: null, notice_text_privato: null, payment_text: null,
  notices_cleared: false, clearance_note: null, areas: 2, unverified: 3, surface: "12000", payers: 2, held: 1, runs: RUNS, approved_run_id: null as string | null,
};
const PAYER = { tax_code: "80000000011", name: "Comune Finto", subject_id: "s1" as string | null, pec: "c@example.test" as string | null, address: null, city: null, cap: null, province: "OR" as string | null, hold_reason: "riesame" as string | null, requested_amount: "10" as string | null, requested_reference: "Nota" as string | null };
const OTHER = { ...PAYER, second_address: "Piazza Due 2", second_cap: "09100", second_city: "Altrove", second_province: null, tax_code: "00000000022", name: "Ente Strade", subject_id: null, pec: null, hold_reason: null, requested_amount: null, requested_reference: null };
const DETAIL = {
  ...YEAR, payer_rows: [PAYER, OTHER],
  indexes: [{ kind: "category", code: "Strada", value: "1.5", source: "Atto", verified: true }, { kind: "basin", code: "b01", value: "2", source: null, verified: false }],
  imports: [{ id: "i1", filename: "finto.xlsx", sha256: "a", status: "confirmed", created_at: "2026-12-01T10:00:00Z" }],
};
const PREVIEW = { ...DETAIL.imports[0], status: "staged", year: 2024, sheet: "riparto", areas: 2, payers: 2, surface: "12000", suggested_amount: null as string | null, anomalies: [] as unknown[] };
const AREA = { id: "a1", tax_code: PAYER.tax_code, category: "Strada", basin: "b01", name: "Via", surface: "100", municipality: "FINTO", provenance: "DOCUMENT_IMPORT", source_year: null as number | null, source_row: 7 as number | null, verified: true, excluded_reason: null as string | null };
const AREAS = { total: 60, items: [AREA, { ...AREA, id: "a2", provenance: "COPIED_FROM_YEAR", source_year: 2020, source_row: null, verified: false }, { ...AREA, id: "a3", excluded_reason: "doppia" }] };
const RUN_PAYERS = [{ tax_code: PAYER.tax_code, name: PAYER.name, surface: "100", weighted: "200", amount: "2000.01" }];
const RUN = {
  ...RUNS[0], year: 2024, residual: "-0.01", coefficient: "0.02", rules_version: "proporzionale-1", payers: RUN_PAYERS,
  anomalies: [{ code: "residual", message: "Residuo di arrotondamento" }], reconciliation: { expected_total: "2000.01", compared: 1, differences: [] } as unknown,
};
const CELL = { amount: "1080", hold_reason: "riesame" as string | null, requested_amount: null as string | null, requested_reference: "Nota" as string | null, notice: { id: "n1", status: "draft", outdated: true } as unknown };
const MATRIX = { years: [2023, 2024], items: [
  { tax_code: PAYER.tax_code, name: PAYER.name, subject_id: "s1", total: "1080", years: { 2024: CELL } },
  { tax_code: OTHER.tax_code, name: OTHER.name, subject_id: null, total: "0", years: { 2023: { amount: null, hold_reason: null, requested_amount: "5", requested_reference: null, notice: { id: "n2", status: "final", outdated: false } }, 2024: { amount: "3", hold_reason: null, requested_amount: null, requested_reference: null, notice: null } } },
] };
const NOTICE = { id: "n1", tax_code: PAYER.tax_code, name: PAYER.name, total: "1080", status: "draft", sha256: "x", protocol_reference: null as string | null, cancel_reason: null as string | null, positions: [{ year: 2023, amount: "1" }, { year: 2024, amount: "2" }] };
const NOTICES = { items: [NOTICE, { ...NOTICE, id: "n2", status: "final", protocol_reference: "1/2026" }, { ...NOTICE, id: "n3", status: "cancelled", cancel_reason: "errore" }] };

let responses: Record<string, unknown>;

function grant(...keys: string[]) {
  session.mockReturnValue({ status: "ready", token: "token", grantedSectionKeys: keys.map((key) => `ruolo.scarichi.${key}`) });
}

beforeEach(() => {
  grant("view", "manage", "approve");
  responses = {
    "/years": { items: [YEAR] }, "/years/2024": DETAIL, "/imports/i1": PREVIEW, "/years/2024/areas": AREAS, "/years/2024/audit": { items: [{ id: 1, action: "update", entity: "year", before: { amount: "1" }, after: { amount: "2" }, reason: "rettifica", actor_id: 1, created_at: "2026-12-01T10:00:00Z" }] },
    "/runs/r2": RUN, "/runs/r1": { ...RUN, ...RUNS[1], reconciliation: null }, "/runs/r2/compare/r1": { items: [
      { tax_code: "1", name: "A", amount: "2", previous: "1", difference: "1", variation: "100.5", flagged: true }, { tax_code: "2", name: "B", amount: "2", previous: "0", difference: "2", variation: null, flagged: false },
    ] }, "/matrix": MATRIX, "/notices": NOTICES,
  };
  api.readScarichi.mockImplementation(async (_token: string, path: string) => {
    const value = responses[path.split("?")[0]];
    if (value instanceof Error) throw value;
    return value;
  });
  api.sendScarichi.mockResolvedValue({});
  api.downloadScarichi.mockResolvedValue(undefined);
});

function showYears() {
  render(<ScarichiPage />);
  fireEvent.click(screen.getByRole("tab", { name: "Annualità" }));
}

afterEach(() => { cleanup(); vi.clearAllMocks(); });

async function openYear(view?: string) {
  showYears();
  fireEvent.click(await screen.findByRole("button", { name: "2024" }));
  await screen.findByRole("tablist", { name: "Dettaglio 2024" });
  if (view) fireEvent.click(screen.getByRole("tab", { name: view }));
}

function fill(form: HTMLElement, values: Record<string, string>) {
  for (const [label, value] of Object.entries(values)) fireEvent.change(within(form).getByLabelText(label), { target: { value } });
  fireEvent.submit(form);
}

async function confirm(label: string, reason = "motivo", prompt = "Motivazione", scope = screen.getByRole("main")) {
  fireEvent.click(within(scope).getAllByRole("button", { name: label })[0]);
  fireEvent.change(within(scope).getByLabelText(`${prompt}: ${label}`), { target: { value: reason } });
  fireEvent.click(within(scope).getByRole("button", { name: `Conferma ${label.toLowerCase()}` }));
  await waitFor(() => expect(within(scope).getAllByRole("button", { name: label })[0]).toBeEnabled());
}

const sent = (method: string, path: string, body: unknown) => waitFor(() => expect(api.sendScarichi).toHaveBeenCalledWith("token", method, path, body));

describe("access", () => {
  it("waits for the session and refuses users without the section", () => {
    session.mockReturnValue({ status: "loading", token: null, grantedSectionKeys: [] });
    const view = render(<ScarichiPage />);
    expect(screen.getByRole("status")).toHaveTextContent("Verifica accesso");
    grant();
    view.rerender(<ScarichiPage />);
    expect(screen.getByRole("alert")).toHaveTextContent("non autorizzato");
  });

  it("shows no command to a read-only user", async () => {
    grant("view");
    responses["/years/2024"] = { ...DETAIL, act_reference: null, amount_source: null };
    await openYear();
    expect(screen.getByText("Non indicato")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Salva|Crea|Calcola|Copia/ })).toBeNull();
    for (const view of ["Importazione", "Superfici", "Contribuenti", "Bacini e indici", "Riparti"]) {
      fireEvent.click(screen.getByRole("tab", { name: view }));
      if (view === "Superfici") await screen.findByText("Copiata dal 2020");
      expect(screen.queryByRole("button", { name: /Modifica|Salva|Nuov|Simula/ })).toBeNull();
    }
    cleanup();
    responses["/years/2024"] = DETAIL;
    await openYear();
    expect(screen.getByText("Atto finto")).toBeInTheDocument();
  });
});

describe("years", () => {
  it("creates and calculates years, reporting each outcome", async () => {
    responses["/years"] = { items: [YEAR, { ...YEAR, year: 2023, closed: true, held: 0, approved_run_id: "x", notices_cleared: true }, { ...YEAR, year: 1998, amount: null, runs: [] }] };
    showYears();
    expect(await screen.findByText("Non calcolato")).toBeInTheDocument();
    const box = screen.getByLabelText("Seleziona 2024");
    fireEvent.click(box); fireEvent.click(box); fireEvent.click(box);
    fireEvent.click(screen.getByLabelText("Seleziona 1998"));
    api.sendScarichi.mockResolvedValueOnce({ items: [{ year: 2024, run: { version: 3 }, error: null }, { year: 1998, run: null, error: "Importo mancante" }] });
    fireEvent.click(screen.getByRole("button", { name: "Calcola le annualità selezionate" }));
    expect(await screen.findByText("1998: Importo mancante")).toBeInTheDocument();
    expect(screen.getByText("2024: calcolata la versione 3")).toBeInTheDocument();
    await sent("POST", "/runs", { years: [2024, 1998] });
    api.sendScarichi.mockRejectedValueOnce(new Error("Annualità già presente"));
    fill(screen.getByRole("form", { name: "Crea annualità" }), { "Nuovo anno": "2031" });
    expect(await screen.findByRole("alert")).toHaveTextContent("già presente");
    await sent("POST", "/years", { year: 2031 });
  });

  it("previews the drafts of the selected years and creates them one by one", async () => {
    showYears();
    const prepare = await screen.findByRole("button", { name: "Prepara le bozze degli avvisi" });
    expect(prepare).toBeDisabled();
    fireEvent.click(screen.getByLabelText("Seleziona 2024"));
    api.sendScarichi.mockRejectedValueOnce(new Error("Annualità chiusa"));
    fireEvent.click(prepare);
    expect(await screen.findByText("Annualità chiusa")).toBeInTheDocument();
    const item = { tax_code: "RSSMRA80A01H501U", name: "Rossi Mario", category: "privato", years: [2021, 2024], total: "30", state: "new", reason: null };
    const plan = { years: [2021, 2024], layout: "separate", skipped: [{ tax_code: "00000000022", name: "Ente Strade", reason: "2024: posizione sospesa (riesame)" }], items: [
      item,
      { ...item, tax_code: "80000000011", name: "Comune Finto", category: "comune", years: [2024], state: "existing" },
      { ...item, tax_code: "00000000033", name: "Ditta", category: null, years: [2024], state: "conflict", reason: "Esiste già un avviso attivo" },
      { ...item, tax_code: "00000000044", name: "Altra Ditta", years: [2024] },
    ] };
    fireEvent.change(screen.getByLabelText("Impaginazione degli avvisi"), { target: { value: "separate" } });
    api.sendScarichi.mockResolvedValueOnce(plan).mockResolvedValueOnce({ items: [] }).mockRejectedValueOnce(new Error("Riparto superato"));
    fireEvent.click(prepare);
    const preview = await screen.findByRole("region", { name: "Anteprima degli avvisi" });
    await sent("POST", "/notices/plan", { years: [2024], layout: "separate" });
    expect(preview).toHaveTextContent("4 avvisi per le annualità 2021, 2024: 2 da creare");
    for (const text of ["Bozza già pronta", "Avviso diverso già attivo", "Da classificare", "Comune", "2021, 2024", "Ente Strade: 2024: posizione sospesa (riesame)"]) expect(preview).toHaveTextContent(text);
    fireEvent.click(screen.getByRole("button", { name: "Conferma: crea 2 bozze" }));
    expect(await screen.findByText(/Creazione 2 di 2: bozze pronte/)).toBeInTheDocument();
    expect(screen.getByText("Altra Ditta: Riparto superato")).toBeInTheDocument();
    await sent("POST", "/notices", { tax_code: "RSSMRA80A01H501U", years: [2021, 2024], layout: "separate" });
    expect(screen.queryByRole("region", { name: "Anteprima degli avvisi" })).toBeNull();
    api.sendScarichi.mockResolvedValueOnce({ ...plan, items: [{ ...item, state: "existing" }], skipped: [] });
    fireEvent.click(prepare);
    expect(await screen.findByRole("button", { name: "Conferma: crea 0 bozze" })).toBeDisabled();
  });

  it("opens on the guided preparation of the notices", async () => {
    render(<ScarichiPage />);
    expect(screen.getByRole("tab", { name: "Prepara gli avvisi" })).toHaveAttribute("aria-selected", "true");
    expect(await screen.findByRole("region", { name: "Prepara gli avvisi" })).toBeInTheDocument();
  });

  it("handles an empty archive and loading errors", async () => {
    responses["/years"] = { items: [] };
    showYears();
    expect(await screen.findByText(/Nessuna annualità/)).toBeInTheDocument();
    cleanup();
    responses["/years"] = new Error("rete");
    showYears();
    expect(await screen.findByRole("alert")).toHaveTextContent("rete");
    cleanup();
    responses["/years"] = { items: [YEAR] };
    responses["/years/2024"] = new Error("guasto");
    showYears();
    fireEvent.click(await screen.findByRole("button", { name: "2024" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("guasto");
  });

  it("edits data, verifies, authorizes, closes and copies", async () => {
    await openYear();
    const form = screen.getByRole("form", { name: "Salva dati annualità" });
    fill(form, { "Motivo della modifica": "rettifica", "Importo da ripartire (€, senza separatore delle migliaia)": "2100,50" });
    await sent("PATCH", "/years/2024", { amount: "2100.50", amount_source: "Excel", act_reference: "Atto finto", reason: "rettifica", notice_text: null, notice_text_ente: null, notice_text_privato: null, payment_text: null });
    await confirm("Segna dati verificati");
    await sent("POST", "/years/2024/verify", { reason: "motivo" });
    await confirm("Autorizza avvisi", "nota", "Atto o nota dell'ufficio");
    await sent("PUT", "/years/2024/clearance", { cleared: true, note: "nota" });
    await confirm("Chiudi annualità");
    await sent("PATCH", "/years/2024", { closed: true, reason: "motivo" });
    fireEvent.click(screen.getByRole("button", { name: "Chiudi annualità" }));
    fireEvent.click(screen.getByRole("button", { name: "Chiudi" }));
    const payers = screen.getByRole("checkbox", { name: "Contribuenti" });
    fireEvent.click(payers); fireEvent.click(payers); fireEvent.click(payers);
    fill(screen.getByRole("form", { name: "Copia dati" }), { "Anno di origine": "2020" });
    await sent("POST", "/years/2024/copy", { source_year: 2020, parts: ["indexes", "areas"] });
  });

  it("offers the opposite commands on a closed and authorized year", async () => {
    responses["/years/2024"] = { ...DETAIL, closed: true, notices_cleared: true, clearance_note: "nota", amount: null };
    await openYear();
    expect(screen.getByText("Avvisi autorizzati: nota")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Riapri annualità" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Revoca autorizzazione avvisi" })).toBeInTheDocument();
    fill(screen.getByRole("form", { name: "Salva dati annualità" }), { "Motivo della modifica": "x" });
    await waitFor(() => expect(api.sendScarichi.mock.calls[0][3]).toMatchObject({ amount: null }));
  });
});

describe("year archive", () => {
  it("previews, confirms and rolls back an import", async () => {
    await openYear("Importazione");
    const input = screen.getByLabelText("File del riparto (.xlsx)");
    fireEvent.change(input, { target: { files: [] } });
    expect(api.uploadScarichi).not.toHaveBeenCalled();
    api.uploadScarichi.mockResolvedValueOnce({ ...PREVIEW, anomalies: [{ severity: "error", code: "x", message: "Bacino mancante", row: 4 }, { severity: "info", code: "y", message: "Nota", row: null }] });
    fireEvent.change(input, { target: { files: [new File(["x"], "finto.xlsx")] } });
    expect(await screen.findByText("Bacino mancante")).toBeInTheDocument();
    expect(api.uploadScarichi).toHaveBeenCalledWith("token", "/years/2024/imports", expect.any(File));
    expect(screen.getByRole("button", { name: "Conferma importazione" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "finto.xlsx" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Conferma importazione" })).toBeEnabled());
    api.sendScarichi.mockResolvedValueOnce({ ...PREVIEW, status: "confirmed" });
    fireEvent.click(screen.getByRole("button", { name: "Conferma importazione" }));
    await screen.findByRole("button", { name: "Annulla importazione" });
    fireEvent.click(screen.getByRole("button", { name: "Scarica anomalie" }));
    await waitFor(() => expect(api.downloadScarichi).toHaveBeenCalledWith("token", "/imports/i1/anomalies.csv", "anomalie_2024.csv"));
    api.sendScarichi.mockResolvedValueOnce({ ...PREVIEW, status: "confirmed" });
    await waitFor(() => expect(screen.getByRole("button", { name: "Annulla importazione" })).toBeEnabled());
    await confirm("Annulla importazione");
    await sent("POST", "/imports/i1/rollback", { reason: "motivo" });
  });

  it("searches, pages, corrects and adds areas", async () => {
    await openYear("Superfici");
    expect(await screen.findAllByText("Importata, riga 7")).toHaveLength(2);
    expect(screen.getByText("Copiata dal 2020")).toBeInTheDocument();
    expect(screen.getByText("Esclusa: doppia")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Successiva" }));
    fireEvent.click(await screen.findByRole("button", { name: "Precedente" }));
    fireEvent.change(screen.getByLabelText("Cerca superfici"), { target: { value: "via" } });
    await waitFor(() => expect(api.readScarichi).toHaveBeenCalledWith("token", "/years/2024/areas?q=via&page=1&page_size=50"));
    fireEvent.click((await screen.findAllByRole("button", { name: "Modifica" }))[0]);
    fill(screen.getByRole("form", { name: "Salva superficie" }), { "Superficie mq": "120,5", "Motivo della modifica": "misura" });
    await waitFor(() => expect(screen.queryByRole("form", { name: "Salva superficie" })).toBeNull());
    expect(api.sendScarichi.mock.calls[0]).toMatchObject(["token", "PUT", "/years/2024/areas/a1", { surface: "120.5", provenance: "CORRECTION", excluded_reason: null }]);
    fireEvent.click(screen.getByRole("button", { name: "Nuova superficie" }));
    fill(screen.getByRole("form", { name: "Salva superficie" }), { Descrizione: "Nuova" });
    await waitFor(() => expect(api.sendScarichi.mock.calls[1]).toMatchObject(["token", "POST", "/years/2024/areas", { name: "Nuova", provenance: "MANUAL_ENTRY" }]));
  });

  it("edits payers and indexes and shows the history", async () => {
    await openYear("Contribuenti");
    expect(screen.getByRole("link", { name: "Apri scheda" })).toHaveAttribute("href", "/utenze/s1");
    expect(screen.getByText("PEC assente")).toBeInTheDocument();
    expect(screen.getByText("2° indirizzo: Piazza Due 2 09100 Altrove")).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Modifica" })[0]);
    fill(screen.getByRole("form", { name: "Salva contribuente" }), { "Motivo di sospensione": "", "Provincia (sigla, es. OR)": "CA", "Secondo indirizzo: via": "Piazza Due 2", "Secondo indirizzo: CAP": "09100", "Importo già richiesto fuori da GAIA": "10,5", "Motivo della modifica": "chiuso" });
    await waitFor(() => expect(screen.queryByRole("form", { name: "Salva contribuente" })).toBeNull());
    expect(api.sendScarichi.mock.calls[0]).toMatchObject(["token", "PUT", "/years/2024/payers/80000000011", { hold_reason: null, province: "CA", second_address: "Piazza Due 2", second_cap: "09100", second_name: null, requested_amount: "10.5" }]);
    fireEvent.click(screen.getByRole("button", { name: "Nuovo contribuente" }));
    fill(screen.getByRole("form", { name: "Salva contribuente" }), { "CF/P.IVA": "00000000033", Denominazione: "Ente" });
    await waitFor(() => expect(api.sendScarichi.mock.calls[1]).toMatchObject(["token", "PUT", "/years/2024/payers/00000000033", { name: "Ente", requested_amount: null }]));
    fireEvent.click(screen.getByRole("tab", { name: "Bacini e indici" }));
    expect(screen.getByText("1,5")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Tipo di indice"), { target: { value: "basin" } });
    fill(screen.getByRole("form", { name: "Salva indice" }), { Codice: "b09", Valore: "1,25", "Atto o fonte": "Atto" });
    await sent("PUT", "/years/2024/indexes", { kind: "basin", code: "b09", value: "1.25", source: "Atto" });
    fireEvent.click(screen.getByRole("tab", { name: "Storico" }));
    expect(await screen.findByText("rettifica")).toBeInTheDocument();
  });

  it("reviews, compares, approves and simulates runs", async () => {
    await openYear("Riparti");
    fireEvent.click(screen.getByRole("button", { name: "Versione 2" }));
    expect(await screen.findByText(/1 contribuenti, 0 differenze/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Soglia di variazione"), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Confronta con versione 1" }));
    expect(await screen.findByText("100,5%")).toBeInTheDocument();
    expect(screen.getByText("Nuovo")).toBeInTheDocument();
    expect(api.readScarichi).toHaveBeenCalledWith("token", "/runs/r2/compare/r1?threshold=5");
    fireEvent.click(screen.getByRole("button", { name: "Scarica CSV" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Approva riparto" })).toBeEnabled());
    await confirm("Approva riparto");
    await sent("POST", "/runs/r2/approve", { reason: "motivo" });
    fireEvent.click(screen.getByRole("button", { name: "Versione 1" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Approva riparto" })).toBeNull());
    api.sendScarichi.mockResolvedValue({ amount: "4000", allocated: "4000", payers: RUN_PAYERS });
    fill(screen.getByRole("form", { name: "Simula senza salvare" }), { "Importo ipotetico (vuoto: quello dell'annualità)": "4000,00" });
    expect(await screen.findByText(/Simulazione senza effetti/)).toBeInTheDocument();
    await sent("POST", "/years/2024/simulate", { amount: "4000.00" });
  });

  it("explains a year without runs or with a single one", async () => {
    responses["/years/2024"] = { ...DETAIL, runs: [] };
    await openYear("Riparti");
    expect(screen.getByText("Nessun riparto calcolato.")).toBeInTheDocument();
    api.sendScarichi.mockResolvedValue({ amount: "1", allocated: "1", payers: [] });
    fireEvent.submit(screen.getByRole("form", { name: "Simula senza salvare" }));
    await sent("POST", "/years/2024/simulate", { amount: null });
    cleanup();
    responses["/years/2024"] = { ...DETAIL, runs: [RUNS[0]] };
    await openYear("Riparti");
    fireEvent.click(screen.getByRole("button", { name: "Versione 2" }));
    expect(await screen.findByText(/Confronto con l'Excel/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Soglia di variazione")).toBeNull();
  });
});

describe("positions and notices", () => {
  it("prepares drafts payer by payer and keeps failures apart", async () => {
    showYears();
    fireEvent.click(screen.getByRole("tab", { name: "Posizioni pluriennali" }));
    expect(screen.getByText("Caricamento posizioni...")).toBeInTheDocument();
    expect(await screen.findByText("Bozza: riparto superato, da annullare e rigenerare")).toBeInTheDocument();
    expect(screen.getByText("Nessun riparto approvato", { exact: false })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Seleziona i visibili" }));
    fireEvent.click(screen.getByRole("button", { name: "Azzera selezione" }));
    fireEvent.click(screen.getByLabelText("Seleziona Comune Finto"));
    fireEvent.click(screen.getByLabelText("Seleziona Ente Strade"));
    const year = screen.getByLabelText("Anno 2024");
    fireEvent.click(year); fireEvent.click(year); fireEvent.click(year);
    fireEvent.change(screen.getByLabelText("Formato avvisi"), { target: { value: "cumulative" } });
    api.sendScarichi.mockRejectedValueOnce(new Error("posizione sospesa"));
    fireEvent.click(screen.getByRole("button", { name: "Prepara bozze per 2 contribuenti" }));
    expect(await screen.findByText("1 pronti, 1 non preparati.")).toBeInTheDocument();
    expect(screen.getByText("80000000011: posizione sospesa")).toBeInTheDocument();
    await sent("POST", "/notices", { tax_code: "00000000022", years: [2024], layout: "cumulative" });
    fireEvent.change(screen.getByLabelText("Cerca contribuente"), { target: { value: "strade" } });
    expect(screen.queryByLabelText("Seleziona Comune Finto")).toBeNull();
  });

  it("shows read-only positions and their loading error", async () => {
    grant("view");
    showYears();
    fireEvent.click(screen.getByRole("tab", { name: "Posizioni pluriennali" }));
    await screen.findByLabelText("Anno 2024");
    expect(screen.queryByLabelText("Formato avvisi")).toBeNull();
    expect(screen.queryByRole("group", { name: "Importi già richiesti" })).toBeNull();
    cleanup();
    responses["/matrix"] = new Error("rete");
    showYears();
    fireEvent.click(screen.getByRole("tab", { name: "Posizioni pluriennali" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("rete");
  });

  it("previews the amounts already requested and records them only on confirmation", async () => {
    const row = { row: 2, tax_code: PAYER.tax_code, year: 2024, amount: "1234.5", reference: "Nota finta", name: PAYER.name, status: "valid", message: null };
    const broken = { ...row, row: 3, tax_code: null, year: null, amount: null, name: null, status: "rejected", message: "Anno non valido" };
    const good = { sha256: "abc", total: "1234.5", counts: { valid: 1, equal: 0, conflict: 0, rejected: 0 }, rows: [row] };
    const file = new File(["x"], "importi.csv");
    showYears();
    fireEvent.click(screen.getByRole("tab", { name: "Posizioni pluriennali" }));
    const box = within(await screen.findByRole("group", { name: "Importi già richiesti" }));
    const input = box.getByLabelText("File degli importi (.xlsx o .csv)");
    fireEvent.click(box.getByRole("button", { name: "Scarica modello" }));
    await waitFor(() => expect(api.downloadScarichi).toHaveBeenCalledWith("token", "/requested/template.xlsx", "importi_scarichi_richiesti.xlsx"));
    fireEvent.change(input, { target: { files: [] } });
    expect(api.uploadScarichi).not.toHaveBeenCalled();

    api.uploadScarichi.mockResolvedValueOnce({ ...good, counts: { ...good.counts, rejected: 1 }, rows: [broken, row] });
    fireEvent.change(input, { target: { files: [file] } });
    expect(await box.findByText("Anno non valido")).toBeInTheDocument();
    expect(box.getByText(/Correggi il file/)).toBeInTheDocument();
    await waitFor(() => expect(input).toBeEnabled());
    expect(box.getByRole("button", { name: "Registra 1 importi" })).toBeDisabled();

    api.uploadScarichi.mockResolvedValueOnce({ ...good, counts: { ...good.counts, valid: 0, equal: 1 }, rows: [{ ...row, status: "equal" }] });
    fireEvent.change(input, { target: { files: [file] } });
    expect(await box.findByText("Già uguale")).toBeInTheDocument();
    await waitFor(() => expect(input).toBeEnabled());
    expect(box.getByRole("button", { name: "Registra 0 importi" })).toBeDisabled();

    api.uploadScarichi.mockResolvedValueOnce(good);
    fireEvent.change(input, { target: { files: [file] } });
    const button = await box.findByRole("button", { name: "Registra 1 importi" });
    expect(box.getByText("SHA-256: abc")).toBeInTheDocument();
    await waitFor(() => expect(button).toBeEnabled());
    api.uploadScarichi.mockRejectedValueOnce(new Error("1 righe da correggere"));
    fireEvent.click(button);
    expect(await box.findByRole("alert")).toHaveTextContent("1 righe da correggere");
    api.uploadScarichi.mockResolvedValueOnce(good);
    fireEvent.click(button);
    expect(await box.findByRole("status")).toHaveTextContent("Importi registrati: 1.");
    expect(api.uploadScarichi).toHaveBeenLastCalledWith("token", "/requested/confirm", file, { sha256: "abc" });
    expect(box.queryByRole("table")).toBeNull();
  });

  it("finalizes, records the protocol, cancels and downloads", async () => {
    showYears();
    fireEvent.click(screen.getByRole("tab", { name: "Avvisi" }));
    await screen.findByText("1/2026");
    await confirm("Rendi definitivo");
    await sent("POST", "/notices/n1/finalize", { reason: "motivo" });
    await confirm("Registra protocollo", "2/2026", "Numero e data");
    await sent("PUT", "/notices/n2/protocol", { reference: "2/2026" });
    await confirm("Annulla avviso");
    await sent("POST", "/notices/n1/cancel", { reason: "motivo" });
    fireEvent.click(screen.getAllByRole("button", { name: "PDF" })[0]);
    await waitFor(() => expect(api.downloadScarichi).toHaveBeenCalledWith("token", "/notices/n1/pdf", "scarichi_80000000011.pdf"));
    await waitFor(() => expect(screen.getByRole("button", { name: "Scarica ZIP (2)" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Scarica ZIP (2)" }));
    await waitFor(() => expect(api.downloadScarichi).toHaveBeenCalledWith("token", "/notices/archive", "avvisi_scarichi.zip", ["n1", "n2"]));
    fireEvent.click(screen.getByRole("button", { name: "Aggiorna le bozze" }));
    await sent("POST", "/notices/refresh-drafts", {});
  });
});

it("formats values without hiding unknown states", () => {
  expect(euro(null)).toBe("—");
  expect(euro("1234.5")).toMatch(/1\.234,50/);
  expect(statusLabel("altro")).toBe("altro");
  expect(message("x")).toBe("Operazione non riuscita");
});
