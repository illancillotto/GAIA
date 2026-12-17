import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import ScarichiPage from "@/app/ruolo/scarichi/page";
import { parseAmount, proposedCategory, yearStatus } from "@/components/ruolo/scarichi/dashboard";
import type { ScarichiYear, Simulation } from "@/types/ruolo-scarichi";

// Synthetic data: every name, code and amount is invented.
const api = vi.hoisted(() => ({ readScarichi: vi.fn(), sendScarichi: vi.fn(), uploadScarichi: vi.fn(), downloadScarichi: vi.fn() }));
const session = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ruolo-scarichi-api", () => api);
vi.mock("@/lib/use-session-bootstrap", () => ({ useSessionBootstrap: session }));
vi.mock("@/components/ruolo/module-page", () => ({ RuoloModulePage: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));

const BASE: ScarichiYear = {
  year: 2024, closed: false, amount: "2000", amount_source: "Rendiconto finto", act_reference: "Atto finto", notice_text: null, notice_text_ente: null, notice_text_privato: null, payment_text: null,
  notices_cleared: false, clearance_note: null, areas: 3, unverified: 0, surface: "12000", payers: 3, held: 0,
  runs: [{ id: "r1", version: 1, status: "calculated", amount: "2000", allocated: "2000" }], approved_run_id: null, scope: "all", unclassified: 0,
};
const PRIVATE: ScarichiYear = {
  ...BASE, year: 2021, amount: null, amount_source: null, act_reference: null, runs: [], scope: "private", unclassified: 2, unverified: 4,
};
const APPROVED: ScarichiYear = {
  ...BASE, year: 2025, runs: [{ id: "r9", version: 2, status: "approved", amount: "500", allocated: "500" }], approved_run_id: "r9",
};
const EMPTY: ScarichiYear = { ...BASE, year: 2026, areas: 0, amount: null, runs: [] };
const PAYERS = [
  { tax_code: "80000000011", name: "Comune Finto", surface: "2000", weighted: "54000", amount: "1080", private: null, category: null },
  { tax_code: "00000000022", name: "Ente Strade", surface: "4000", weighted: "40000", amount: "800", private: false, category: "ente" as const },
  { tax_code: "RSSMRA80A01H501U", name: "Rossi Mario", surface: "6000", weighted: "6000", amount: "120", private: true, category: "privato" as const },
];
const SIMULATION: Simulation = {
  year: 2024, scope: "all", amount: "2000", weighted_total: "100000", allocated: "2000", residual: "0", coefficient: "0.02", charged: "2000", unclassified: 0, payers: PAYERS,
};

let years: ScarichiYear[];
let simulations: Record<string, unknown>;

function grant(...keys: string[]) {
  session.mockReturnValue({ status: "ready", token: "token", grantedSectionKeys: keys.map((key) => `ruolo.scarichi.${key}`) });
}

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  let reject: (error: Error) => void = () => undefined;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

beforeEach(() => {
  grant("view", "manage", "approve");
  years = [PRIVATE, BASE, APPROVED, EMPTY];
  simulations = {
    "/years/2024/simulate": SIMULATION,
    "/years/2021/simulate": { ...SIMULATION, year: 2021, scope: "private", charged: "120", unclassified: 1 },
    "/years/2025/simulate": { ...SIMULATION, year: 2025 },
  };
  api.readScarichi.mockImplementation(async (_token: string, path: string) => {
    if (path === "/years") return { items: years };
    if (path === "/runs/r9") return { ...APPROVED.runs[0], year: 2025, residual: "0", coefficient: "0.02", rules_version: "x", anomalies: [], reconciliation: null, payers: PAYERS.slice(1).map((payer) => ({ tax_code: payer.tax_code, name: payer.name, surface: payer.surface, weighted: payer.weighted, amount: payer.amount })) };
    throw new Error(`inatteso ${path}`);
  });
  api.sendScarichi.mockImplementation(async (_token: string, _method: string, path: string) => {
    const value = simulations[path];
    if (value instanceof Error) throw value;
    if (value) return value;
    return path === "/runs" ? { items: [{ year: 2024, run: { version: 2 }, error: null }] } : {};
  });
});

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const sent = (method: string, path: string, body?: unknown) => waitFor(() => expect(api.sendScarichi).toHaveBeenCalledWith("token", method, path, body ?? expect.anything()));

/** The page opens on the practices: these tests start from «Riparto e dati». */
function showRiparto() {
  render(<ScarichiPage />);
  const button = screen.queryByRole("button", { name: "Riparto e dati" });
  if (button) fireEvent.click(button);
}

function tile(year: number) {
  return within(screen.getByRole("article", { name: `Annualità ${year}` }));
}

describe("helpers", () => {
  it("reads Italian and plain amounts and rejects the rest", () => {
    expect(parseAmount("767.666,64")).toBe("767666.64");
    expect(parseAmount("€ 767666,6")).toBe("767666.6");
    expect(parseAmount("767666.64")).toBe("767666.64");
    expect(parseAmount("767.666")).toBeNull();
    expect(parseAmount("0")).toBeNull();
    expect(parseAmount("abc")).toBeNull();
  });

  it("proposes only towns as public", () => {
    expect(proposedCategory(" Comune Finto")).toBe("comune");
    expect(proposedCategory("Comunello srl")).toBe("privato");
    expect(proposedCategory("Ministero Finto")).toBe("ente");
    expect(proposedCategory("REGIONE FINTA")).toBe("ente");
  });

  it("explains the state of a year", () => {
    expect(yearStatus(EMPTY).label).toBe("Dati mancanti");
    expect(yearStatus(PRIVATE).label).toBe("4 da verificare");
    expect(yearStatus({ ...PRIVATE, unverified: 0 }).label).toBe("2 da classificare");
    expect(yearStatus({ ...PRIVATE, unverified: 0, unclassified: 0 }).label).toBe("Da calcolare");
    expect(yearStatus(APPROVED).label).toBe("Approvato v2");
    expect(yearStatus(BASE).label).toBe("Calcolato v1");
  });
});

describe("dashboard", () => {
  it("prepares the missing years with one click", async () => {
    showRiparto();
    expect(await screen.findAllByText("Annualità non predisposta", { exact: false })).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Predisponi 2022, 2023" }));
    await sent("POST", "/years", { year: 2022 });
    await sent("POST", "/years", { year: 2023 });
  });

  it("previews while typing, saves, calculates and approves", async () => {
    showRiparto();
    const year = await screen.findByLabelText("Cifra da ripartire 2024");
    expect(year).toHaveValue("2.000,00");
    expect(await tile(2024).findByText("3 su 3")).toBeInTheDocument();
    fireEvent.click(tile(2024).getByRole("button", { name: "Approva v1" }));
    await sent("POST", "/runs/r1/approve", { reason: "Dashboard riparto: approvato" });
    // The refresh after a command redraws the tiles: read the field again.
    await waitFor(() => expect(screen.getByLabelText("Cifra da ripartire 2024")).not.toBe(year));
    const input = screen.getByLabelText("Cifra da ripartire 2024");

    fireEvent.change(input, { target: { value: "abc" } });
    expect(tile(2024).getByRole("alert")).toHaveTextContent("Importo non valido");
    expect(tile(2024).queryByRole("button", { name: "Approva v1" })).toBeNull();
    fireEvent.change(input, { target: { value: "2.500,00" } });
    await sent("POST", "/years/2024/simulate", { amount: "2500.00" });
    fireEvent.change(tile(2024).getByLabelText("Fonte 2024"), { target: { value: " " } });
    fireEvent.change(tile(2024).getByLabelText("Atto 2024"), { target: { value: "Delibera finta" } });
    simulations["/runs"] = { items: [{ year: 2024, run: null, error: "Superfici o indici ancora da verificare" }] };
    fireEvent.click(tile(2024).getByRole("button", { name: "Salva e calcola" }));
    expect(await tile(2024).findByText("Superfici o indici ancora da verificare")).toBeInTheDocument();
    await sent("PATCH", "/years/2024", { amount: "2500.00", amount_source: null, act_reference: "Delibera finta", reason: "Dashboard riparto: importo e atti" });
    delete simulations["/runs"];
    fireEvent.change(tile(2024).getByLabelText("Atto 2024"), { target: { value: "" } });
    fireEvent.change(tile(2024).getByLabelText("Fonte 2024"), { target: { value: "Rendiconto" } });
    fireEvent.click(tile(2024).getByRole("button", { name: "Salva e calcola" }));
    await sent("PATCH", "/years/2024", { amount: "2500.00", amount_source: "Rendiconto", act_reference: null, reason: "Dashboard riparto: importo e atti" });
    await sent("POST", "/runs", { years: [2024] });
  });

  it("verifies data, switches to private payers and calculates without changes", async () => {
    showRiparto();
    await screen.findByRole("article", { name: "Annualità 2021" });
    expect(tile(2021).getByLabelText("Cifra da ripartire 2021")).toHaveValue("");
    fireEvent.click(tile(2021).getByRole("button", { name: "Segna verificati" }));
    await sent("POST", "/years/2021/verify", { reason: "Dashboard riparto: dati controllati" });
    fireEvent.click(tile(2021).getByLabelText("Solo privati"));
    await sent("PATCH", "/years/2021", { scope: "all", reason: "Dashboard riparto: soggetti da riscuotere" });
    fireEvent.click(tile(2024).getByLabelText("Solo privati"));
    await sent("PATCH", "/years/2024", { scope: "private", reason: "Dashboard riparto: soggetti da riscuotere" });
    expect(tile(2026).getByLabelText("Cifra da ripartire 2026")).toBeDisabled();
    expect(tile(2026).queryByRole("button", { name: /Calcola/ })).toBeNull();
    fireEvent.click(await tile(2025).findByRole("button", { name: "Calcola" }));
    await sent("POST", "/runs", { years: [2025] });
    expect(api.sendScarichi).not.toHaveBeenCalledWith("token", "PATCH", "/years/2025", expect.anything());
  });

  it("classifies Comuni, other public bodies and private payers from the detail", async () => {
    showRiparto();
    fireEvent.change(await screen.findByLabelText("Cifra da ripartire 2021"), { target: { value: "2000" } });
    expect(await tile(2021).findByText("Quota pubblici")).toBeInTheDocument();
    fireEvent.click(tile(2021).getByRole("button", { name: "2021" }));
    const detail = within(await screen.findByRole("region", { name: "Dettaglio 2021" }));
    const town = within(detail.getByRole("group", { name: "Classe di Comune Finto" }));
    expect(town.getByRole("button", { name: "Comune" })).toHaveAttribute("aria-pressed", "true");
    expect(detail.getAllByText("non richiesta")).toHaveLength(2);
    fireEvent.click(within(detail.getByRole("group", { name: "Classe di Ente Strade" })).getByRole("button", { name: "Ente" }));
    fireEvent.click(within(detail.getByRole("group", { name: "Classe di Rossi Mario" })).getByRole("button", { name: "Ente" }));
    fireEvent.click(detail.getByRole("button", { name: "Salva classificazione (2)" }));
    await sent("PUT", "/years/2021/classification", { reason: "Dashboard riparto: Comuni, enti e privati", items: [
      { tax_code: "80000000011", category: "comune" }, { tax_code: "RSSMRA80A01H501U", category: "ente" },
    ] });
    fireEvent.change(detail.getByLabelText("Cerca soggetto"), { target: { value: "rossi" } });
    expect(detail.queryByText("Ente Strade")).toBeNull();
    expect(detail.getByText("Rossi Mario")).toBeInTheDocument();
  });

  it("shows the approved run or a hint when nothing is previewed", async () => {
    grant("view");
    showRiparto();
    fireEvent.click(await screen.findByRole("button", { name: "2025" }));
    const detail = within(await screen.findByRole("region", { name: "Dettaglio 2025" }));
    expect(await detail.findByText("Ente Strade")).toBeInTheDocument();
    expect(within(detail.getByRole("group", { name: "Classe di Ente Strade" })).getByRole("button", { name: "Ente" })).toBeDisabled();
    expect(tile(2025).getByText("500,00 €", { exact: false })).toBeInTheDocument();
    expect(tile(2024).getByText(/3 soggetti/)).toBeInTheDocument();
    expect(tile(2024).getByLabelText("Cifra da ripartire 2024")).toBeDisabled();
    expect(screen.queryByRole("button", { name: /Predisponi|Calcola|Approva/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "2024" }));
    expect(await screen.findByText("Scrivi la cifra da ripartire per vedere le quote.")).toBeInTheDocument();
    api.readScarichi.mockImplementation(async (_token: string, path: string) => {
      if (path === "/years") return { items: years };
      throw new Error("riparto illeggibile");
    });
    cleanup();
    showRiparto();
    fireEvent.click(await screen.findByRole("button", { name: "2025" }));
    expect(await screen.findByText("riparto illeggibile")).toBeInTheDocument();
  });

  it("lets an editor calculate the saved amount and see proposals without saving them", async () => {
    grant("view", "manage");
    years = [PRIVATE, { ...BASE, closed: true }];
    showRiparto();
    await screen.findByRole("article", { name: "Annualità 2024" });
    expect(screen.queryByLabelText("Fonte 2024")).toBeNull();
    fireEvent.click(await tile(2024).findByRole("button", { name: "Calcola" }));
    await sent("POST", "/runs", { years: [2024] });
    fireEvent.change(tile(2021).getByLabelText("Cifra da ripartire 2021"), { target: { value: "2000" } });
    fireEvent.click(tile(2021).getByRole("button", { name: "2021" }));
    const detail = within(await screen.findByRole("region", { name: "Dettaglio 2021" }));
    expect(within(await detail.findByRole("group", { name: "Classe di Comune Finto" })).getByRole("button", { name: "Privato" })).toBeDisabled();
    expect(detail.queryByRole("button", { name: /Salva classificazione/ })).toBeNull();
  });

  it("ignores previews overtaken by newer typing and reports failures", async () => {
    const first = deferred<Simulation>();
    const second = deferred<Simulation>();
    const pending = [first, second];
    api.sendScarichi.mockImplementation(async (_token: string, _method: string, path: string) => {
      if (path === "/years/2024/simulate") return (pending.shift() ?? { promise: Promise.reject(new Error("Nessuna superficie da ripartire")) }).promise;
      return {};
    });
    years = [BASE];
    showRiparto();
    const input = await screen.findByLabelText("Cifra da ripartire 2024");
    await waitFor(() => expect(api.sendScarichi).toHaveBeenCalledTimes(1));
    fireEvent.change(input, { target: { value: "3000" } });
    await act(async () => { first.resolve(SIMULATION); });
    await waitFor(() => expect(api.sendScarichi).toHaveBeenCalledTimes(2));
    fireEvent.change(input, { target: { value: "4000" } });
    await act(async () => { second.reject(new Error("tardivo")); });
    expect(await tile(2024).findByText("Nessuna superficie da ripartire")).toBeInTheDocument();
    expect(screen.queryByText("tardivo")).toBeNull();
  });
});
