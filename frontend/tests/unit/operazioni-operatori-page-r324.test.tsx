import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import OperatoriPage from "@/app/operazioni/operatori/page";

const mocks = vi.hoisted(() => ({
  params: new URLSearchParams(),
  currentUser: { id: 1, username: "admin", role: "admin" } as Record<string, unknown>,
  getOperators: vi.fn(),
  getAreas: vi.fn(),
  getOperatorDetail: vi.fn(),
  getUnlinkedOperators: vi.fn(),
  autoLinkGaiaOperators: vi.fn(),
  bulkImportOperatorsAsGaiaUsers: vi.fn(),
  inviteOperator: vi.fn(),
  updateGateMobileConsolePermissions: vi.fn(),
  writeText: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => mocks.params,
}));

vi.mock("@/features/operazioni/api/client", () => ({
  getOperators: mocks.getOperators,
  getAreas: mocks.getAreas,
  getOperatorDetail: mocks.getOperatorDetail,
  getUnlinkedOperators: mocks.getUnlinkedOperators,
  autoLinkGaiaOperators: mocks.autoLinkGaiaOperators,
  bulkImportOperatorsAsGaiaUsers: mocks.bulkImportOperatorsAsGaiaUsers,
  inviteOperator: mocks.inviteOperator,
  updateGateMobileConsolePermissions: mocks.updateGateMobileConsolePermissions,
}));

vi.mock("@/components/operazioni/operazioni-module-page", () => ({
  OperazioniModulePage: ({
    title,
    description,
    breadcrumb,
    children,
  }: {
    title: string;
    description: string;
    breadcrumb: string;
    children: (context: { currentUser: unknown }) => ReactNode;
  }) => (
    <section>
      <h1>{title}</h1>
      <p>{description}</p>
      <p data-testid="module-breadcrumb">{breadcrumb}</p>
      {children({ currentUser: mocks.currentUser })}
    </section>
  ),
}));

type Deferred<T> = {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason: unknown) => void;
};

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

type Fixture = Record<string, unknown>;

function makeOperator(overrides: Fixture): Fixture {
  return {
    id: "op",
    wc_id: 0,
    username: null,
    email: null,
    first_name: null,
    last_name: null,
    tax: null,
    role: null,
    enabled: true,
    gate_mobile_console_enabled: false,
    gate_mobile_console_role: null,
    gaia_user_id: null,
    wc_synced_at: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    current_fuel_cards: [],
    ...overrides,
  };
}

const OP_A = makeOperator({
  id: "op-a",
  wc_id: 1,
  first_name: "Mario",
  last_name: "Rossi",
  role: "capo_squadra",
  email: "mario@example.test",
  tax: "RSSMRA80",
  gaia_user_id: 10,
  gate_mobile_console_enabled: true,
  gate_mobile_console_role: "console_admin",
  current_fuel_cards: [
    { id: "c1", codice: " FC-1 ", pan: "PAN-1", is_blocked: false, expires_at: null },
    { id: "c2", codice: null, pan: "PAN-2", is_blocked: false, expires_at: null },
  ],
});
const OP_B = makeOperator({
  id: "op-b",
  wc_id: 2,
  username: "bianchi",
  role: "operaio",
  enabled: false,
  gate_mobile_console_enabled: true,
  gate_mobile_console_role: "device_manager",
});
const OP_C = makeOperator({
  id: "op-c",
  wc_id: 3,
  first_name: "",
  last_name: "",
  email: "c@example.test",
  role: "admin_area",
  gate_mobile_console_enabled: true,
  gate_mobile_console_role: "team_manager",
});
const OP_D = makeOperator({
  id: "op-d",
  wc_id: 4,
  role: "  ",
  gate_mobile_console_enabled: true,
  gate_mobile_console_role: "viewer",
});
const OP_E = makeOperator({
  id: "op-e",
  wc_id: 5,
  first_name: "Luca",
  gate_mobile_console_enabled: true,
  gate_mobile_console_role: null,
});

const AREAS = [
  { id: "ar-1", wc_id: 11, name: "Distretto Nord", color: "#ff0000", is_district: true, description: "Zona nord" },
  { id: "ar-2", wc_id: 12, name: "Distretto Sud", color: null, is_district: true, description: null },
  { id: "ar-3", wc_id: 13, name: "Area Officina", color: null, is_district: false, description: null },
];

function makeDetail(operator: Fixture, overrides: Fixture = {}): Fixture {
  return {
    operator: { ...operator },
    stats: {
      fuel_cards_count: 2,
      fuel_logs_count: 2,
      usage_sessions_count: 3,
      total_liters: "1250",
      total_fuel_cost: "321.5",
      total_km_travelled: "12.34",
      most_used_vehicle: { vehicle_id: "v1", vehicle_label: "Panda AB123", usage_count: 7, km_travelled: "88" },
      last_used_vehicle_label: "Ducato XY",
    },
    current_fuel_cards: [
      { id: "dc1", codice: "DC-1", pan: "DPAN-1", is_blocked: false, expires_at: null },
      { id: "dc2", codice: null, pan: "DPAN-2", is_blocked: false, expires_at: null },
    ],
    recent_fuel_logs: [
      {
        id: "fl1",
        vehicle_id: "v1",
        vehicle_label: "Panda AB123",
        fueled_at: "2026-03-04T10:05:00Z",
        liters: "40.5",
        total_cost: "70",
        odometer_km: "1200",
        station_name: "Stazione Uno",
      },
      {
        id: "fl2",
        vehicle_id: "v2",
        vehicle_label: "Ducato XY",
        fueled_at: "non-una-data",
        liters: "abc",
        total_cost: null,
        odometer_km: null,
        station_name: null,
      },
    ],
    recent_usage_sessions: [
      {
        id: "us1",
        vehicle_id: "v1",
        vehicle_label: "Panda Sessione",
        started_at: "2026-03-04T08:00:00Z",
        ended_at: null,
        status: "open",
        km_travelled: "",
      },
      {
        id: "us2",
        vehicle_id: "v2",
        vehicle_label: "Ducato Sessione",
        started_at: "2026-03-03T08:00:00Z",
        ended_at: "2026-03-03T12:00:00Z",
        status: "closed",
        km_travelled: "15",
      },
    ],
    ...overrides,
  };
}

function setupDefaults(): void {
  mocks.getOperators.mockResolvedValue({ items: [OP_A, OP_B, OP_C, OP_D, OP_E], total: 42 });
  mocks.getAreas.mockResolvedValue({ items: AREAS });
  mocks.getUnlinkedOperators.mockResolvedValue({ items: [], total: 0 });
}

async function renderLoaded(): Promise<void> {
  render(<OperatoriPage />);
  await waitFor(() => expect(mocks.getOperators).toHaveBeenCalled());
  await waitFor(() => expect(mocks.getUnlinkedOperators).toHaveBeenCalled());
  await waitFor(() => expect(screen.queryByText("Caricamento operatori in corso.")).not.toBeInTheDocument());
  await act(async () => {
    await Promise.resolve();
  });
}

function desktopCard(name: string): HTMLElement {
  const buttons = screen.getAllByRole("button").filter((button) => within(button).queryAllByText(name).length > 0 && button.textContent?.includes("Contatti"));
  expect(buttons).toHaveLength(1);
  return buttons[0];
}

function mobileCard(name: string): HTMLElement {
  const buttons = screen.getAllByRole("button").filter((button) => within(button).queryAllByText(name).length > 0 && button.textContent?.includes("Carta:"));
  expect(buttons).toHaveLength(1);
  return buttons[0];
}

function modal(): HTMLElement {
  return screen.getByText("Dettaglio operatore").closest("div.fixed") as HTMLElement;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.params = new URLSearchParams();
  mocks.currentUser = { id: 1, username: "admin", role: "admin" };
  mocks.writeText.mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { value: { writeText: mocks.writeText }, configurable: true });
  setupDefaults();
});

afterEach(() => {
  vi.useRealTimers();
  document.body.style.overflow = "";
});

describe("OperatoriPage list, metrics and organigram", () => {
  test("renders module chrome, metrics, cards and role groups from loaded data", async () => {
    await renderLoaded();

    expect(screen.getByRole("heading", { name: "Operatori", level: 1 })).toBeInTheDocument();
    expect(screen.getByText("Anagrafica operatori, ruoli, abilitazioni e organigramma aree/utenti.")).toBeInTheDocument();
    expect(screen.getByTestId("module-breadcrumb")).toHaveTextContent("Lista");
    expect(mocks.getOperators).toHaveBeenCalledWith({ page_size: "50" });
    expect(mocks.getAreas).toHaveBeenCalledWith({ page_size: "100" });

    expect(screen.getByText("Sintesi")).toBeInTheDocument();
    expect(
      screen.getByText("4 operatori abilitati, 1 disabilitati · 3 aree · ruolo principale: Senza ruolo."),
    ).toBeInTheDocument();
    expect(screen.getByText("Nessuna ricerca testuale applicata.")).toBeInTheDocument();

    const metricValue = (label: string) => screen.getByText(label, { selector: "p.mb-1\\.5" }).nextSibling?.textContent;
    expect(metricValue("Operatori")).toBe("42");
    expect(metricValue("Abilitati")).toBe("4");
    expect(metricValue("Disabilitati")).toBe("1");
    expect(metricValue("Ruoli")).toBe("4");

    const cardA = desktopCard("Mario Rossi");
    expect(within(cardA).getByText("MR")).toBeInTheDocument();
    expect(within(cardA).getByText("Abilitato")).toBeInTheDocument();
    expect(within(cardA).getByText("capo squadra")).toBeInTheDocument();
    expect(within(cardA).getByText("GAIA 10")).toBeInTheDocument();
    expect(within(cardA).getByText("Console Console admin")).toBeInTheDocument();
    expect(within(cardA).getByText("FC-1")).toBeInTheDocument();
    expect(cardA.textContent).toContain("Email: mario@example.test");
    expect(cardA.textContent).toContain("CF: RSSMRA80");
    expect(cardA).toHaveClass("cursor-pointer");
    expect(cardA.querySelector(".bg-gradient-to-br")).toHaveClass("from-amber-50");

    const cardB = desktopCard("bianchi");
    expect(within(cardB).getByText("BI")).toBeInTheDocument();
    expect(within(cardB).getByText("Disabilitato")).toBeInTheDocument();
    expect(within(cardB).getByText("Console Device manager")).toBeInTheDocument();
    expect(within(cardB).getByText("Nessuna carta")).toBeInTheDocument();
    expect(cardB.textContent).toContain("Email: —");
    expect(cardB.textContent).toContain("CF: —");
    expect(cardB.querySelector(".bg-gradient-to-br")).toHaveClass("from-gray-50");

    const cardC = desktopCard("c@example.test");
    expect(within(cardC).getByText("Console Team manager")).toBeInTheDocument();
    expect(cardC.querySelector(".bg-gradient-to-br")).toHaveClass("from-sky-50");

    const cardD = desktopCard("Operatore 4");
    expect(within(cardD).getByText("O4")).toBeInTheDocument();
    expect(within(cardD).getByText("Console Viewer")).toBeInTheDocument();
    expect(cardD.querySelector(".bg-gradient-to-br")).toHaveClass("from-emerald-50");

    const cardE = desktopCard("Luca");
    expect(within(cardE).getByText("LU")).toBeInTheDocument();
    expect(within(cardE).getByText("Senza ruolo")).toBeInTheDocument();
    expect(within(cardE).getByText("Console Non assegnato")).toBeInTheDocument();

    const mobileA = mobileCard("Mario Rossi");
    expect(within(mobileA).getByText("capo squadra · mario@example.test · RSSMRA80 · GAIA 10")).toBeInTheDocument();
    expect(within(mobileA).getByText("Carta: FC-1")).toBeInTheDocument();
    expect(mobileA.textContent).toContain("WC 1 · GAIA 10");
    expect(within(mobileA).getByText("Console")).toBeInTheDocument();
    expect(within(mobileA).getByText("Ok")).toBeInTheDocument();
    const mobileB = mobileCard("bianchi");
    expect(within(mobileB).getAllByText("operaio")).toHaveLength(2);
    expect(within(mobileB).getByText("Off")).toBeInTheDocument();
    const mobileD = mobileCard("Operatore 4");
    // characterization: known inconsistency - mobile card shows a whitespace-only role verbatim, desktop shows "Senza ruolo".
    expect(mobileD.querySelector("p.mt-0\\.5")?.textContent).toBe("  ");
    const mobileE = mobileCard("Luca");
    expect(mobileE.querySelector("p.mt-0\\.5")?.textContent).toBe("—");

    const roleSelect = screen.getByLabelText("Filtro stato");
    expect(Array.from((roleSelect as HTMLSelectElement).options).map((option) => [option.value, option.text])).toEqual([
      ["", "Tutti i ruoli"],
      ["admin_area", "admin area"],
      ["capo_squadra", "capo squadra"],
      ["operaio", "operaio"],
    ]);

    expect(screen.getByText("Usa il filtro ruolo e clicca una card per aprire il dettaglio admin con carte, consumi e utilizzo mezzi.")).toBeInTheDocument();

    const areasPanel = screen.getByText("Organigramma aree").closest("article") as HTMLElement;
    expect(within(areasPanel).getByText("Distretto Nord")).toBeInTheDocument();
    expect(within(areasPanel).getByText("Zona nord")).toBeInTheDocument();
    const colored = within(areasPanel).getByLabelText("Colore area #ff0000");
    expect(colored).toHaveTextContent("●");
    expect(colored).toHaveAttribute("title", "#ff0000");
    expect(colored).toHaveClass("bg-white");
    const uncolored = within(areasPanel).getByLabelText("Colore non definito");
    expect(uncolored).toHaveTextContent("—");
    expect(uncolored).not.toHaveAttribute("title");
    expect(uncolored).toHaveClass("bg-[#f6f7f4]");
    expect(within(areasPanel).getByText("Area Officina")).toBeInTheDocument();
    expect(within(areasPanel).getByText("WC 13")).toBeInTheDocument();

    const usersPanel = screen.getByText("Organigramma utenti").closest("article") as HTMLElement;
    const groupTitles = Array.from(usersPanel.querySelectorAll("p.text-sm.font-semibold.text-gray-900")).map((node) => node.textContent);
    expect(groupTitles).toEqual(["Senza ruolo", "admin area", "capo squadra", "operaio"]);
    const senzaRuoloGroup = within(usersPanel).getByText("Senza ruolo").closest("div.rounded-\\[24px\\]") as HTMLElement;
    const senzaRuoloNames = Array.from(senzaRuoloGroup.querySelectorAll("p.text-sm.font-medium")).map((node) => node.textContent);
    expect(senzaRuoloNames).toEqual(["Luca", "Operatore 4"]);
    expect(within(senzaRuoloGroup).getByText("2")).toBeInTheDocument();
    const operaioGroup = within(usersPanel).getByText("operaio").closest("div.rounded-\\[24px\\]") as HTMLElement;
    expect(within(operaioGroup).getAllByText("bianchi")).toHaveLength(2);
    expect(within(operaioGroup).getByText("Off")).toBeInTheDocument();
    const capoGroup = within(usersPanel).getByText("capo squadra").closest("div.rounded-\\[24px\\]") as HTMLElement;
    expect(within(capoGroup).getByText("mario@example.test")).toBeInTheDocument();
    expect(within(capoGroup).getByText("Ok")).toBeInTheDocument();
    const senzaRuoloContacts = Array.from(senzaRuoloGroup.querySelectorAll("p.text-xs")).map((node) => node.textContent);
    expect(senzaRuoloContacts).toEqual(["—", "—"]);
    expect(within(usersPanel).queryByText(/Mostrati i primi 12/)).not.toBeInTheDocument();
  });

  test("shows only the first 12 users of a large role group and falls back to item counts", async () => {
    const many = Array.from({ length: 13 }, (_, index) =>
      makeOperator({ id: `m-${index}`, wc_id: 100 + index, username: `user${String(index).padStart(2, "0")}`, role: "operaio" }),
    );
    mocks.getOperators.mockResolvedValue({ items: many });
    mocks.getAreas.mockResolvedValue({ items: [AREAS[2]], total: 9 });

    await renderLoaded();

    const metricValue = (label: string) => screen.getByText(label, { selector: "p.mb-1\\.5" }).nextSibling?.textContent;
    expect(metricValue("Operatori")).toBe("13");
    expect(screen.getByText("13 operatori abilitati, 0 disabilitati · 9 aree · ruolo principale: operaio.")).toBeInTheDocument();
    expect(screen.getByText("Mostrati i primi 12 utenti (totale 13). Applica filtri sopra per restringere.")).toBeInTheDocument();
    const usersPanel = screen.getByText("Organigramma utenti").closest("article") as HTMLElement;
    expect(within(usersPanel).queryByText("user12")).not.toBeInTheDocument();
    expect(within(usersPanel).getAllByText("user11")).toHaveLength(2);
    expect(screen.getByText("Nessun distretto marcato (`is_district=false` per tutte le aree).")).toBeInTheDocument();
  });

  test("renders empty states when the API returns no collections", async () => {
    mocks.getOperators.mockResolvedValue({});
    mocks.getAreas.mockResolvedValue({});

    await renderLoaded();

    const metricValue = (label: string) => screen.getByText(label, { selector: "p.mb-1\\.5" }).nextSibling?.textContent;
    expect(metricValue("Operatori")).toBe("0");
    expect(metricValue("Ruoli")).toBe("0");
    expect(screen.getByText("0 operatori abilitati, 0 disabilitati · 0 aree · ruolo principale: —.")).toBeInTheDocument();
    expect(screen.getByText("Nessun operatore trovato")).toBeInTheDocument();
    expect(screen.getByText("Nessuna area trovata")).toBeInTheDocument();
    expect(screen.getByText("Nessun operatore")).toBeInTheDocument();
  });

  test("shows loading placeholders until both requests settle", async () => {
    const operators = deferred<unknown>();
    mocks.getOperators.mockReturnValue(operators.promise);

    render(<OperatoriPage />);

    expect(screen.getByText("Caricamento operatori in corso.")).toBeInTheDocument();
    expect(screen.getByText("Caricamento aree in corso.")).toBeInTheDocument();
    expect(screen.getByText("Calcolo organigramma in corso.")).toBeInTheDocument();

    await act(async () => {
      operators.resolve({ items: [OP_A], total: 1 });
    });
    await waitFor(() => expect(screen.queryByText("Caricamento operatori in corso.")).not.toBeInTheDocument());
    await waitFor(() => expect(mocks.getUnlinkedOperators).toHaveBeenCalled());
    expect(desktopCard("Mario Rossi")).toBeInTheDocument();
  });

  test("reports load errors with the Error message", async () => {
    mocks.getOperators.mockRejectedValue(new Error("Servizio non disponibile"));

    await renderLoaded();

    expect(screen.getByText("Caricamento non riuscito")).toBeInTheDocument();
    expect(screen.getByText("Servizio non disponibile")).toBeInTheDocument();
    expect(screen.queryByText("Sintesi")).not.toBeInTheDocument();
  });

  test("reports load errors with the fallback for non-Error rejections and clears it on reload", async () => {
    mocks.getOperators.mockRejectedValueOnce("boom");

    await renderLoaded();

    expect(screen.getByText("Errore nel caricamento operatori")).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText("Cerca per nome, email, username o CF"), { target: { value: "x" } });
    await waitFor(() => expect(screen.queryByText("Errore nel caricamento operatori")).not.toBeInTheDocument());
    expect(screen.getByText("Sintesi")).toBeInTheDocument();
  });

  test("sends trimmed search, role and enabled filters to the operators API", async () => {
    await renderLoaded();

    fireEvent.change(screen.getByPlaceholderText("Cerca per nome, email, username o CF"), { target: { value: "  mario " } });
    await waitFor(() => expect(mocks.getOperators).toHaveBeenLastCalledWith({ page_size: "50", search: "mario" }));
    expect(screen.getByText("Ricerca: mario")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Filtro stato"), { target: { value: "capo_squadra" } });
    await waitFor(() =>
      expect(mocks.getOperators).toHaveBeenLastCalledWith({ page_size: "50", search: "mario", role: "capo_squadra" }),
    );
    const activeFilter = screen.getByText("Filtro attivo").parentElement as HTMLElement;
    expect(within(activeFilter).getByText("capo squadra")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Abilitazione"), { target: { value: "false" } });
    await waitFor(() =>
      expect(mocks.getOperators).toHaveBeenLastCalledWith({
        page_size: "50",
        search: "mario",
        role: "capo_squadra",
        enabled: "false",
      }),
    );

    fireEvent.change(screen.getByPlaceholderText("Cerca per nome, email, username o CF"), { target: { value: "   " } });
    await waitFor(() =>
      expect(mocks.getOperators).toHaveBeenLastCalledWith({ page_size: "50", role: "capo_squadra", enabled: "false" }),
    );
    expect(screen.getByText("Nessuna ricerca testuale applicata.")).toBeInTheDocument();
    await waitFor(() => expect(mocks.getAreas).toHaveBeenCalledTimes(5));
  });
});

describe("OperatoriPage detail access", () => {
  test("non-admin users cannot open the detail and see the organigram hint", async () => {
    mocks.currentUser = { id: 2, username: "viewer", role: "viewer" };
    mocks.params = new URLSearchParams("operatorId=op-a");

    await renderLoaded();

    const card = desktopCard("Mario Rossi");
    expect(card).toHaveClass("cursor-default");
    fireEvent.click(card);
    fireEvent.click(mobileCard("Mario Rossi"));
    expect(mocks.getOperatorDetail).not.toHaveBeenCalled();
    expect(screen.queryByText("Dettaglio operatore")).not.toBeInTheDocument();
    // characterization: known bug - "&apos;" sits in a JS string (page.tsx ~L1141), so the entity is rendered literally.
    expect(screen.getByText("Usa il filtro ruolo per costruire rapidamente l&apos;organigramma utenti qui sotto.")).toBeInTheDocument();
  });

  test("super admin auto-opens the requested operator once", async () => {
    mocks.currentUser = { id: 3, username: "root", role: "super_admin" };
    mocks.params = new URLSearchParams("operatorId=op-b");
    mocks.getOperatorDetail.mockResolvedValue(makeDetail(OP_B));

    await renderLoaded();

    await waitFor(() => expect(mocks.getOperatorDetail).toHaveBeenCalledWith("op-b"));
    await waitFor(() => expect(within(modal()).getByText("KPI operativi")).toBeInTheDocument());
    expect(within(modal()).getByRole("heading", { name: "bianchi" })).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText("Cerca per nome, email, username o CF"), { target: { value: "b" } });
    await waitFor(() => expect(mocks.getOperators).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(mocks.getAreas).toHaveBeenCalledTimes(2));
    expect(mocks.getOperatorDetail).toHaveBeenCalledTimes(1);
  });

  test("does not auto-open an operator missing from the list", async () => {
    mocks.params = new URLSearchParams("operatorId=missing");

    await renderLoaded();

    expect(mocks.getOperatorDetail).not.toHaveBeenCalled();
  });

  test("admin opens the detail modal and sees KPIs, profile, fuel logs and usage sessions", async () => {
    const detail = deferred<unknown>();
    mocks.getOperatorDetail.mockReturnValue(detail.promise);

    await renderLoaded();

    fireEvent.click(desktopCard("Mario Rossi"));
    expect(mocks.getOperatorDetail).toHaveBeenCalledWith("op-a");
    expect(within(modal()).getByText("Caricamento dettaglio operatore.")).toBeInTheDocument();
    expect(within(modal()).getByText("capo squadra · WC 1 · GAIA 10")).toBeInTheDocument();
    expect(document.body.style.overflow).toBe("hidden");

    await act(async () => {
      detail.resolve(makeDetail(OP_A));
    });

    const dialog = modal();
    await waitFor(() => expect(within(dialog).getByText("KPI operativi")).toBeInTheDocument());
    const kpi = (label: string) => within(dialog).getByText(label).nextSibling?.textContent;
    expect(kpi("Carte")).toBe("2");
    expect(kpi("Litri")).toBe("1250 L");
    expect(kpi("Costo")).toBe(new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR", maximumFractionDigits: 2 }).format(321.5));
    expect(kpi("Km percorsi")).toBe("12,3 km");
    expect(kpi("Utilizzi mezzo")).toBe("3");
    expect(within(dialog).getAllByText("Panda AB123").length).toBeGreaterThan(0);
    expect(within(dialog).getByText("7 utilizzi · 88 km")).toBeInTheDocument();

    expect(dialog.textContent).toContain("Email: mario@example.test");
    expect(dialog.textContent).toContain("Username: —");
    expect(dialog.textContent).toContain("Codice fiscale: RSSMRA80");
    expect(dialog.textContent).toContain("Stato: Abilitato");
    expect(dialog.textContent).toContain("Ultimo mezzo usato: Ducato XY");
    expect(within(dialog).getByText("DC-1")).toBeInTheDocument();
    expect(within(dialog).getByText("DPAN-2")).toBeInTheDocument();
    expect(within(dialog).getByText("Abilitato · Console admin")).toBeInTheDocument();
    expect(within(dialog).getByText("Console on")).toHaveClass("bg-emerald-50");

    const fuelSection = within(dialog).getByText("Ultimi rifornimenti").closest("div.rounded-\\[24px\\]") as HTMLElement;
    expect(within(fuelSection).getByText("2 record")).toBeInTheDocument();
    const fueledAt = new Date("2026-03-04T10:05:00Z").toLocaleString("it-IT", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
    expect(within(fuelSection).getByText(`${fueledAt} · Stazione Uno`)).toBeInTheDocument();
    expect(within(fuelSection).getByText("40,5 L")).toBeInTheDocument();
    expect(within(fuelSection).getByText("Km 1200")).toBeInTheDocument();
    expect(within(fuelSection).getAllByText("—").length).toBeGreaterThan(0);
    expect(within(fuelSection).getByText("Costo —")).toBeInTheDocument();
    expect(within(fuelSection).getByText("Km —")).toBeInTheDocument();

    const usageSection = within(dialog).getByText("Ultimi utilizzi mezzo").closest("div.rounded-\\[24px\\]") as HTMLElement;
    expect(within(usageSection).getByText("open")).toHaveClass("bg-amber-100");
    expect(within(usageSection).getByText("closed")).toHaveClass("bg-emerald-50");
    expect(within(usageSection).getByText("Km sessione —")).toBeInTheDocument();
    expect(within(usageSection).getByText("Km sessione 15 km")).toBeInTheDocument();
    expect(usageSection.textContent).toContain("· Fine —");

    fireEvent.keyDown(window, { key: "Enter" });
    expect(screen.getByText("Dettaglio operatore")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByText("Dettaglio operatore")).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe("");
  });

  test("detail without vehicles, cards, logs or sessions shows the empty placeholders", async () => {
    mocks.getOperatorDetail.mockResolvedValue(
      makeDetail(
        { ...OP_B, current_fuel_cards: null },
        {
          stats: {
            fuel_cards_count: 0,
            fuel_logs_count: 0,
            usage_sessions_count: 0,
            total_liters: "0",
            total_fuel_cost: null,
            total_km_travelled: "0",
            most_used_vehicle: null,
            last_used_vehicle_label: null,
          },
          current_fuel_cards: null,
          recent_fuel_logs: [],
          recent_usage_sessions: [],
        },
      ),
    );

    await renderLoaded();

    fireEvent.click(mobileCard("bianchi"));
    const dialog = modal();
    await waitFor(() => expect(within(dialog).getByText("KPI operativi")).toBeInTheDocument());
    expect(within(dialog).getByText("Nessuna sessione mezzo disponibile.")).toBeInTheDocument();
    expect(within(dialog).getByText("Nessuna carta assegnata.")).toBeInTheDocument();
    expect(within(dialog).getByText("Nessun dato carburante disponibile.")).toBeInTheDocument();
    expect(within(dialog).getByText("Nessun utilizzo mezzo disponibile.")).toBeInTheDocument();
    expect(dialog.textContent).toContain("Stato: Disabilitato");
    expect(dialog.textContent).toContain("Ultimo mezzo usato: —");
    expect(dialog.textContent).toContain("Username: bianchi");
    expect(dialog.textContent).toContain("Email: —");
    expect(dialog.textContent).toContain("Codice fiscale: —");
    expect(within(dialog).getByText("operaio · WC 2")).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "Chiudi" }));
    expect(screen.queryByText("Dettaglio operatore")).not.toBeInTheDocument();
  });

  test("detail for a different operator id is ignored", async () => {
    mocks.getOperatorDetail.mockResolvedValue(makeDetail({ ...OP_B, id: "other" }));

    await renderLoaded();

    fireEvent.click(desktopCard("Mario Rossi"));
    await waitFor(() => expect(within(modal()).getByText("Nessun dettaglio disponibile.")).toBeInTheDocument());
    expect(within(modal()).getByRole("heading", { name: "Mario Rossi" })).toBeInTheDocument();
  });

  test("detail errors show the Error message or the fallback", async () => {
    mocks.getOperatorDetail.mockRejectedValueOnce(new Error("Dettaglio rotto"));
    mocks.getOperatorDetail.mockRejectedValueOnce(42);

    await renderLoaded();

    fireEvent.click(desktopCard("Mario Rossi"));
    await waitFor(() => expect(within(modal()).getByText("Dettaglio rotto")).toBeInTheDocument());
    fireEvent.click(within(modal()).getByRole("button", { name: "Chiudi" }));

    fireEvent.click(desktopCard("bianchi"));
    await waitFor(() => expect(within(modal()).getByText("Errore nel caricamento dettaglio operatore")).toBeInTheDocument());
  });
});

describe("OperatoriPage GaTe Mobile console permissions", () => {
  test("detail of a console-disabled operator stays read-only after the viewer loses admin rights", async () => {
    mocks.getOperatorDetail.mockResolvedValue(makeDetail({ ...OP_B, gate_mobile_console_enabled: false, gate_mobile_console_role: null }));

    const view = render(<OperatoriPage />);
    await waitFor(() => expect(screen.queryByText("Caricamento operatori in corso.")).not.toBeInTheDocument());
    await waitFor(() => expect(mocks.getUnlinkedOperators).toHaveBeenCalled());

    fireEvent.click(desktopCard("bianchi"));
    await waitFor(() => expect(within(modal()).getByText("KPI operativi")).toBeInTheDocument());
    expect(within(modal()).getByText("Non abilitato")).toBeInTheDocument();
    expect(within(modal()).getByText("Console off")).toHaveClass("bg-gray-100");
    expect(within(modal()).getByRole("checkbox")).not.toBeChecked();
    expect(within(modal()).getByLabelText("Ruolo console")).toBeDisabled();

    mocks.currentUser = { id: 2, username: "viewer", role: "viewer" };
    view.rerender(<OperatoriPage />);

    expect(within(modal()).getByText("Console off")).toBeInTheDocument();
    expect(within(modal()).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(modal()).queryByRole("button", { name: "Salva permessi console" })).not.toBeInTheDocument();
    expect(mocks.updateGateMobileConsolePermissions).not.toHaveBeenCalled();
  });

  test("saves enabled role, propagates it to the list and shows saving state", async () => {
    mocks.getOperatorDetail.mockResolvedValue(makeDetail(OP_E));
    const save = deferred<unknown>();
    mocks.updateGateMobileConsolePermissions.mockReturnValue(save.promise);

    await renderLoaded();

    fireEvent.click(desktopCard("Luca"));
    const dialog = modal();
    await waitFor(() => expect(within(dialog).getByText("KPI operativi")).toBeInTheDocument());
    const checkbox = within(dialog).getByRole("checkbox");
    const roleSelect = within(dialog).getByLabelText("Ruolo console") as HTMLSelectElement;
    expect(checkbox).toBeChecked();
    expect(roleSelect.value).toBe("viewer");
    expect(roleSelect).not.toBeDisabled();
    expect(Array.from(roleSelect.options).map((option) => [option.value, option.text])).toEqual([
      ["console_admin", "Console admin"],
      ["device_manager", "Device manager"],
      ["team_manager", "Team manager"],
      ["viewer", "Viewer"],
    ]);

    fireEvent.change(roleSelect, { target: { value: "team_manager" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Salva permessi console" }));
    expect(mocks.updateGateMobileConsolePermissions).toHaveBeenCalledWith("op-e", { enabled: true, role: "team_manager" });
    expect(within(dialog).getByRole("button", { name: "Salvataggio..." })).toBeDisabled();
    expect(checkbox).toBeDisabled();

    await act(async () => {
      save.resolve({ ...OP_E, gate_mobile_console_enabled: true, gate_mobile_console_role: "team_manager" });
    });

    await waitFor(() => expect(within(dialog).getByText("Abilitato · Team manager")).toBeInTheDocument());
    expect(within(desktopCard("Luca")).getByText("Console Team manager")).toBeInTheDocument();
    expect(within(desktopCard("Mario Rossi")).getByText("Console Console admin")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Salva permessi console" })).not.toBeDisabled();
  });

  test("disabling the console sends a null role and shows Error messages", async () => {
    mocks.getOperatorDetail.mockResolvedValue(makeDetail(OP_A));
    mocks.updateGateMobileConsolePermissions.mockRejectedValueOnce(new Error("Permesso negato"));
    mocks.updateGateMobileConsolePermissions.mockRejectedValueOnce(null);

    await renderLoaded();

    fireEvent.click(desktopCard("Mario Rossi"));
    const dialog = modal();
    await waitFor(() => expect(within(dialog).getByText("KPI operativi")).toBeInTheDocument());
    const roleSelect = within(dialog).getByLabelText("Ruolo console") as HTMLSelectElement;
    expect(roleSelect.value).toBe("console_admin");

    fireEvent.click(within(dialog).getByRole("checkbox"));
    expect(roleSelect).toBeDisabled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Salva permessi console" }));
    expect(mocks.updateGateMobileConsolePermissions).toHaveBeenLastCalledWith("op-a", { enabled: false, role: null });
    await waitFor(() => expect(within(dialog).getByText("Permesso negato")).toBeInTheDocument());

    fireEvent.click(within(dialog).getByRole("button", { name: "Salva permessi console" }));
    await waitFor(() =>
      expect(within(dialog).getByText("Errore aggiornamento permessi Console GaTe Mobile")).toBeInTheDocument(),
    );
  });

  test("a save resolving after the modal moved to another operator leaves that operator untouched", async () => {
    mocks.getOperatorDetail.mockImplementation(async (id: string) => makeDetail(id === "op-a" ? OP_A : OP_C));
    const firstSave = deferred<unknown>();
    const secondSave = deferred<unknown>();
    mocks.updateGateMobileConsolePermissions.mockReturnValueOnce(firstSave.promise).mockReturnValueOnce(secondSave.promise);

    await renderLoaded();

    fireEvent.click(desktopCard("Mario Rossi"));
    await waitFor(() => expect(within(modal()).getByText("KPI operativi")).toBeInTheDocument());
    fireEvent.click(within(modal()).getByRole("button", { name: "Salva permessi console" }));
    fireEvent.click(within(modal()).getByRole("button", { name: "Chiudi" }));

    fireEvent.click(desktopCard("c@example.test"));
    await waitFor(() => expect(within(modal()).getByText("Abilitato · Team manager")).toBeInTheDocument());

    await act(async () => {
      firstSave.resolve({ ...OP_A, gate_mobile_console_enabled: false, gate_mobile_console_role: null });
    });
    expect(within(modal()).getByRole("heading", { name: "c@example.test" })).toBeInTheDocument();
    expect(within(modal()).getByText("Abilitato · Team manager")).toBeInTheDocument();
    expect(within(desktopCard("Mario Rossi")).queryByText(/^Console /)).not.toBeInTheDocument();

    fireEvent.click(within(modal()).getByRole("button", { name: "Salva permessi console" }));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByText("Dettaglio operatore")).not.toBeInTheDocument();
    await act(async () => {
      secondSave.resolve({ ...OP_C, gate_mobile_console_enabled: true, gate_mobile_console_role: "viewer" });
    });
    expect(within(desktopCard("c@example.test")).getByText("Console Viewer")).toBeInTheDocument();
    expect(screen.queryByText("Dettaglio operatore")).not.toBeInTheDocument();
  });
});

function makeUnlinked(overrides: Fixture): Fixture {
  return {
    id: "u",
    wc_id: 0,
    username: null,
    email: null,
    first_name: null,
    last_name: null,
    role: null,
    enabled: true,
    suggested_gaia_user: null,
    ...overrides,
  };
}

const UNLINKED = [
  makeUnlinked({ id: "u1", wc_id: 201, first_name: "Anna", last_name: "Verdi", role: "operaio", email: "anna@example.test" }),
  makeUnlinked({ id: "u2", wc_id: 202, username: "solo.user", enabled: false }),
  makeUnlinked({ id: "u3", wc_id: 203 }),
  makeUnlinked({ id: "u4", wc_id: 204, username: "u4" }),
  makeUnlinked({ id: "u5", wc_id: 205, username: "u5" }),
  makeUnlinked({ id: "u6", wc_id: 206, username: "u6" }),
  makeUnlinked({ id: "u7", wc_id: 207, username: "u7" }),
];

function reconciliationPanel(): HTMLElement {
  return screen.getByText("Riconciliazione GAIA").closest("article") as HTMLElement;
}

describe("OperatoriPage GAIA reconciliation", () => {
  test("hides the panel when there are no unlinked operators, missing items or a failed load", async () => {
    mocks.getUnlinkedOperators.mockResolvedValueOnce({});
    const first = render(<OperatoriPage />);
    await waitFor(() => expect(mocks.getUnlinkedOperators).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByText("Caricamento operatori in corso.")).not.toBeInTheDocument());
    expect(screen.queryByText("Riconciliazione GAIA")).not.toBeInTheDocument();
    first.unmount();

    mocks.getUnlinkedOperators.mockRejectedValueOnce(new Error("offline"));
    await renderLoaded();
    expect(mocks.getUnlinkedOperators).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("Riconciliazione GAIA")).not.toBeInTheDocument();
  });

  test("previews the first unlinked operators and generates and copies activation links", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mocks.getUnlinkedOperators.mockResolvedValue({ items: UNLINKED, total: 7 });
    const invite = deferred<{ activation_url_path: string }>();
    mocks.inviteOperator.mockReturnValueOnce(invite.promise).mockRejectedValueOnce(new Error("ignored"));

    await renderLoaded();

    const panel = reconciliationPanel();
    expect(within(panel).getByText("7 operatori WC senza account GAIA.")).toBeInTheDocument();
    expect(within(panel).getByText("Verdi Anna")).toBeInTheDocument();
    expect(within(panel).getByText("VA")).toBeInTheDocument();
    expect(within(panel).getByText("operaio · WC 201")).toBeInTheDocument();
    expect(within(panel).getByText("anna@example.test")).toBeInTheDocument();
    expect(within(panel).getByText("solo.user")).toBeInTheDocument();
    expect(within(panel).getByText("— · WC 202")).toBeInTheDocument();
    expect(within(panel).getByText("WC 203")).toBeInTheDocument();
    expect(within(panel).getAllByText("Attivo")).toHaveLength(5);
    expect(within(panel).getAllByText("Off")).toHaveLength(1);
    expect(within(panel).queryByText("u7")).not.toBeInTheDocument();
    expect(within(panel).getByText(/Anteprima dei primi 6 su 7\./)).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Importa tutti (7)" })).toBeInTheDocument();

    const inviteButtons = within(panel).getAllByRole("button", { name: "Genera link di attivazione" });
    expect(inviteButtons).toHaveLength(6);
    fireEvent.click(inviteButtons[0]);
    expect(mocks.inviteOperator).toHaveBeenCalledWith("u1");
    expect(within(panel).getByRole("button", { name: "Generazione link..." })).toBeDisabled();
    await act(async () => {
      invite.resolve({ activation_url_path: "/attiva/abc" });
    });
    const url = `${window.location.origin}/attiva/abc`;
    await waitFor(() => expect(within(panel).getByText(url)).toBeInTheDocument());
    expect(within(panel).getByText("Link di attivazione")).toBeInTheDocument();

    fireEvent.click(within(panel).getByRole("button", { name: "Copia" }));
    expect(mocks.writeText).toHaveBeenCalledWith(url);
    await waitFor(() => expect(within(panel).getByRole("button", { name: "Copiato!" })).toBeInTheDocument());
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    expect(within(panel).getByRole("button", { name: "Copia" })).toBeInTheDocument();

    fireEvent.click(within(panel).getAllByRole("button", { name: "Genera link di attivazione" })[0]);
    expect(mocks.inviteOperator).toHaveBeenLastCalledWith("u2");
    await waitFor(() => expect(within(panel).getAllByRole("button", { name: "Genera link di attivazione" })).toHaveLength(5));
  });

  test("auto-link reports the result or the error and reloads the unlinked list", async () => {
    mocks.getUnlinkedOperators.mockResolvedValue({ items: UNLINKED.slice(0, 2), total: 2 });
    const autoLink = deferred<unknown>();
    mocks.autoLinkGaiaOperators
      .mockReturnValueOnce(autoLink.promise)
      .mockRejectedValueOnce(new Error("Auto-link fallito"))
      .mockRejectedValueOnce(undefined);

    await renderLoaded();

    const panel = reconciliationPanel();
    expect(within(panel).queryByText(/Anteprima dei primi/)).not.toBeInTheDocument();
    const button = within(panel).getByRole("button", { name: "Auto-collega per email / username" });
    fireEvent.click(button);
    expect(within(panel).getByText("In corso...")).toBeInTheDocument();
    await act(async () => {
      autoLink.resolve({ linked: 2, already_linked: 0, skipped: 1 });
    });
    await waitFor(() => expect(within(panel).getByText("Collegati 2, non abbinabili: 1.")).toBeInTheDocument());
    await waitFor(() => expect(mocks.getUnlinkedOperators).toHaveBeenCalledTimes(2));

    fireEvent.click(within(reconciliationPanel()).getByRole("button", { name: "Auto-collega per email / username" }));
    await waitFor(() => expect(within(reconciliationPanel()).getByText("Auto-link fallito")).toBeInTheDocument());

    fireEvent.click(within(reconciliationPanel()).getByRole("button", { name: "Auto-collega per email / username" }));
    await waitFor(() => expect(within(reconciliationPanel()).getByText("Errore")).toBeInTheDocument());
    expect(mocks.getUnlinkedOperators).toHaveBeenCalledTimes(2);
  });

  test("bulk import shows credentials, copies them and returns to the reloaded list", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mocks.getUnlinkedOperators.mockResolvedValueOnce({ items: UNLINKED.slice(0, 2), total: 2 }).mockResolvedValue({ items: [] });
    const bulk = deferred<unknown>();
    mocks.bulkImportOperatorsAsGaiaUsers.mockReturnValueOnce(bulk.promise);

    await renderLoaded();

    fireEvent.click(within(reconciliationPanel()).getByRole("button", { name: "Importa tutti (2)" }));
    expect(within(reconciliationPanel()).getByRole("button", { name: "Importazione in corso..." })).toBeDisabled();
    await act(async () => {
      bulk.resolve({
        created: 1,
        skipped: 1,
        operators: [
          { wc_operator_id: "u1", full_name: "Anna Verdi", username: "averdi", temp_password: "Tmp-1", skipped: false, skip_reason: null },
          { wc_operator_id: "u2", full_name: "", username: "", temp_password: "", skipped: true, skip_reason: "missing" },
        ],
      });
    });

    const panel = reconciliationPanel();
    await waitFor(() => expect(within(panel).getByText("Importazione completata: 1 account creati.")).toBeInTheDocument());
    await waitFor(() => expect(mocks.getUnlinkedOperators).toHaveBeenCalledTimes(2));
    expect(within(panel).getByText("1 account creati")).toBeInTheDocument();
    expect(within(panel).getByText("(1 saltati — nome/username mancanti)")).toBeInTheDocument();
    expect(within(panel).getByText("averdi")).toBeInTheDocument();
    expect(within(panel).getByText("Tmp-1")).toBeInTheDocument();

    fireEvent.click(within(panel).getByRole("button", { name: "Copia tutto" }));
    expect(mocks.writeText).toHaveBeenCalledWith("Nome\tUsername\tPassword temporanea\nAnna Verdi\taverdi\tTmp-1");
    await waitFor(() => expect(within(panel).getByRole("button", { name: "Copiato!" })).toBeInTheDocument());
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    expect(within(panel).getByRole("button", { name: "Copia tutto" })).toBeInTheDocument();

    fireEvent.click(within(panel).getByRole("button", { name: "Chiudi" }));
    await waitFor(() => expect(mocks.getUnlinkedOperators).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(screen.queryByText("Riconciliazione GAIA")).not.toBeInTheDocument());
  });

  test("bulk import without skipped operators and bulk import errors", async () => {
    mocks.getUnlinkedOperators.mockResolvedValue({ items: UNLINKED.slice(0, 1), total: 1 });
    mocks.bulkImportOperatorsAsGaiaUsers
      .mockRejectedValueOnce(new Error("Import fallito"))
      .mockRejectedValueOnce("x")
      .mockResolvedValueOnce({
        created: 1,
        skipped: 0,
        operators: [
          { wc_operator_id: "u1", full_name: "Anna Verdi", username: "averdi", temp_password: "Tmp-1", skipped: false, skip_reason: null },
        ],
      });

    await renderLoaded();

    fireEvent.click(within(reconciliationPanel()).getByRole("button", { name: "Importa tutti (1)" }));
    await waitFor(() => expect(within(reconciliationPanel()).getByText("Import fallito")).toBeInTheDocument());

    fireEvent.click(within(reconciliationPanel()).getByRole("button", { name: "Importa tutti (1)" }));
    await waitFor(() => expect(within(reconciliationPanel()).getByText("Errore durante l'importazione")).toBeInTheDocument());

    fireEvent.click(within(reconciliationPanel()).getByRole("button", { name: "Importa tutti (1)" }));
    await waitFor(() => expect(within(reconciliationPanel()).getByText("1 account creati")).toBeInTheDocument());
    await waitFor(() => expect(mocks.getUnlinkedOperators).toHaveBeenCalledTimes(2));
    expect(within(reconciliationPanel()).queryByText(/saltati/)).not.toBeInTheDocument();
    expect(within(reconciliationPanel()).queryByText("Import fallito")).not.toBeInTheDocument();
  });
});
