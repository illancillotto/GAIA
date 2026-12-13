import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import Page from "@/app/gaia/users/operatori-cruscotto/page";

const mocks = vi.hoisted(() => ({
  token: vi.fn(), current: vi.fn(), users: vi.fn(), collaborators: vi.fn(), devices: vi.fn(),
  summary: vi.fn(), records: vi.fn(), operators: vi.fn(), detail: vi.fn(), assets: vi.fn(),
}));
vi.mock("@/components/app/protected-page", () => ({ ProtectedPage: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));
vi.mock("@/lib/auth", () => ({ getStoredAccessToken: mocks.token }));
vi.mock("@/lib/api", () => ({
  getCurrentUser: mocks.current, listAllApplicationUsers: mocks.users,
  listAllPresenzeCollaborators: mocks.collaborators, getNetworkDevices: mocks.devices,
  getPresenzeCollaboratorSummary: mocks.summary, listPresenzeDailyRecords: mocks.records,
}));
vi.mock("@/features/operazioni/api/client", () => ({ getOperators: mocks.operators, getOperatorDetail: mocks.detail }));
vi.mock("@/features/dotazioni/api", () => ({ dotazioniApi: { operatorAssets: mocks.assets } }));

function operator(values: Record<string, unknown> = {}) {
  return { id: "wc-1", wc_id: 100, gaia_user_id: 7, first_name: "Mario", last_name: "Rossi",
    username: "mrossi", email: "mario@example.local", role: "operator", tax: "SYNTHETIC",
    enabled: true, current_fuel_cards: [{ id: "card", codice: "CARD", pan: "123" }], ...values };
}
function detail(selected = operator(), values: Record<string, unknown> = {}) {
  return { operator: selected, stats: { usage_sessions_count: 1, fuel_logs_count: 1,
    fuel_cards_count: 1, total_km_travelled: "12.5", total_liters: 10 },
    current_fuel_cards: [{ id: "card", codice: "CARD", pan: "123" }],
    recent_usage_sessions: [{ id: "session", vehicle_label: "Mezzo sintetico", started_at: "2026-10-01T07:00:00Z", km_travelled: "12.5", status: "closed" }],
    recent_fuel_logs: [{ id: "fuel", vehicle_label: "Mezzo sintetico", fueled_at: "2026-10-01T09:00:00Z", liters: "10", station_name: "Stazione" }], ...values };
}
function device(values: Record<string, unknown> = {}) {
  return { id: 1, assigned_user_id: 7, resolved_label: "Telefono tecnico", ip_address: "10.0.0.1",
    operating_system: "Android", device_type: "phone", traffic_summary: {
      total_events: 3, blocked_events: 1, allowed_events: 2, bytes_in: 1024, bytes_out: 1024,
      top_peers: [{ label: "Peer", ip_address: "10.0.0.2", events_count: 2, bytes_in: 512, bytes_out: 512 }],
      recent_events: [{ observed_at: "2026-10-01T11:00:00Z", peer_label: "Peer" }, { observed_at: "2026-10-01T10:00:00Z", peer_label: "Altro" }],
    }, ...values };
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.token.mockReturnValue("token");
  mocks.current.mockResolvedValue({ role: "admin", enabled_modules: [] });
  mocks.operators.mockResolvedValue({ items: [operator()], total: 1 });
  mocks.detail.mockImplementation(async () => detail());
  mocks.users.mockResolvedValue([{ id: 7, username: "mrossi", full_name: "Mario Rossi", email: "mario@example.local", is_active: true,
    enabled_modules: ["accessi"], last_login_at: "2026-10-01T08:00:00Z", last_login_ip: "127.0.0.1", login_count: 2 }]);
  mocks.collaborators.mockResolvedValue([{ id: "inaz-1", application_user_id: 7, name: "Mario Rossi", employee_code: "INAZ-99", last_seen_at: "2026-10-01T09:00:00Z" }]);
  mocks.devices.mockResolvedValue({ items: [device()], total: 1 });
  mocks.summary.mockResolvedValue({ items: [{ id: "saldo", description: "Ferie", valid_from: "2026-01-01", valid_to: "2026-12-31", saldo_minutes: 60, fruito_minutes: -30 }] });
  mocks.records.mockResolvedValue({ items: [{ id: "day", detail_anomalies: ["Anomalia"], detail_error: null, detail_status: null, stato: null }], total: 1 });
  mocks.assets.mockResolvedValue({ items: [], total: 0 });
});

function listed(): string[] {
  return screen.queryAllByRole("button", { name: /^Apri la scheda di/ }).map((button) => button.textContent ?? "");
}

async function openOperator(name = "Mario Rossi") {
  fireEvent.click(await screen.findByRole("button", { name: `Apri la scheda di ${name}` }));
  return within(await screen.findByRole("dialog", { name: `Scheda di ${name}` }));
}

type Panel = Awaited<ReturnType<typeof openOperator>>;

async function openTab(panel: Panel, name: string) {
  fireEvent.click(await panel.findByRole("tab", { name }));
  return within(panel.getByRole("tabpanel", { name }));
}

async function closeDrawer(panel: Panel) {
  fireEvent.click(panel.getByRole("button", { name: "Chiudi" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
}

const another = operator({ id: "wc-2", wc_id: 200, gaia_user_id: 8, first_name: "Antonio", last_name: "Piras", username: "apiras", role: "capo_settore", tax: null, current_fuel_cards: [] });

function twoOperators() {
  mocks.operators.mockResolvedValue({ items: [operator(), another], total: 2 });
  mocks.detail.mockImplementation(async (id: string) => detail(id === "wc-2" ? another : operator()));
}

describe("operator directory", () => {
  test("shows links, issues and status, and opens nothing by default", async () => {
    const items = [
      operator(), another,
      operator({ id: "off", gaia_user_id: null, first_name: "Zeno", last_name: null, enabled: false, role: null, current_fuel_cards: undefined }),
      operator({ id: "alias", gaia_user_id: null, first_name: null, last_name: null, username: null, email: "alias@example.local", current_fuel_cards: [] }),
      operator({ id: "fallback", wc_id: 300, gaia_user_id: null, first_name: null, last_name: null, username: " ", email: null }),
    ];
    mocks.operators.mockResolvedValue({ items, total: items.length });
    mocks.users.mockResolvedValue([{ id: 8, username: "apiras", is_active: false }]);
    render(<Page />);
    expect(screen.getByText("Caricamento operatori...")).toBeInTheDocument();
    await screen.findByRole("button", { name: "Apri la scheda di Mario Rossi" });
    expect(listed()).toEqual(["alias@example.local", "Antonio Piras", "Mario Rossi", "Operatore 300", "Zeno"]);
    const row = (name: string) => within(screen.getByRole("button", { name: `Apri la scheda di ${name}` }).closest("tr") as HTMLElement);
    for (const label of ["GAIA", "Giornaliere", "Rete", "Carta carburante", "Navigazione bloccata (1)", "Attivo", "mrossi · mario@example.local", "Operator"]) {
      expect(row("Mario Rossi").getByText(label)).toBeInTheDocument();
    }
    expect(row("Antonio Piras").getByText("Account GAIA inattivo").parentElement).toHaveAttribute("title", "Account GAIA inattivo, Senza giornaliere");
    expect(row("Antonio Piras").getByText("+1")).toBeInTheDocument();
    expect(row("Antonio Piras").getByText("Capo settore")).toBeInTheDocument();
    for (const label of ["Nessuno", "Niente", "Disabilitato", "Senza ruolo"]) expect(row("Zeno").getByText(label)).toBeInTheDocument();
    expect(row("alias@example.local").getByText("Senza utente GAIA")).toBeInTheDocument();
    expect(row("Operatore 300").getByText("WhiteCompany 300")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(mocks.detail).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /^Stato/ }));
    expect(listed().at(-1)).toBe("Zeno");
    fireEvent.click(screen.getByRole("button", { name: /^Collegamenti/ }));
    expect(listed()[0]).toBe("Mario Rossi");
    fireEvent.click(within(screen.getByRole("table")).getByRole("button", { name: /^Da verificare/ }));
    expect(listed()[0]).toBe("Antonio Piras");
  });

  test("combines quick filters, search, role and links", async () => {
    const items = [operator(), another, operator({ id: "off", gaia_user_id: null, first_name: "Zeno", last_name: "Deiana", username: "zeno", email: null, enabled: false, tax: null, current_fuel_cards: [] })];
    mocks.operators.mockResolvedValue({ items, total: 3 });
    render(<Page />);
    await screen.findByRole("button", { name: "Apri la scheda di Mario Rossi" });
    for (const [name, names] of [["Attivi 2", ["Antonio Piras", "Mario Rossi"]], ["Disabilitati 1", ["Zeno Deiana"]], ["Da verificare 2", ["Antonio Piras", "Mario Rossi"]], ["Tutti 3", ["Antonio Piras", "Mario Rossi", "Zeno Deiana"]]] as const) {
      fireEvent.click(screen.getByRole("button", { name }));
      await waitFor(() => expect(listed()).toEqual(names));
    }
    const link = screen.getByLabelText("Filtra per collegamento");
    for (const [value, names] of [["gaia", ["Antonio Piras", "Mario Rossi"]], ["no_gaia", ["Zeno Deiana"]], ["presenze", ["Mario Rossi"]], ["no_presenze", ["Antonio Piras", "Zeno Deiana"]], ["network", ["Mario Rossi"]], ["fuel_card", ["Mario Rossi"]], ["all", ["Antonio Piras", "Mario Rossi", "Zeno Deiana"]]] as const) {
      fireEvent.change(link, { target: { value } });
      await waitFor(() => expect(listed()).toEqual(names));
    }
    fireEvent.change(screen.getByLabelText("Filtra per ruolo"), { target: { value: "Capo settore" } });
    await waitFor(() => expect(listed()).toEqual(["Antonio Piras"]));
    fireEvent.click(screen.getByRole("button", { name: "Azzera filtri" }));
    for (const search of ["INAZ-99", "synthetic", "rossi MARIO"]) {
      fireEvent.change(screen.getByLabelText("Cerca operatori"), { target: { value: search } });
      await waitFor(() => expect(listed()).toEqual(["Mario Rossi"]));
    }
    fireEvent.change(screen.getByLabelText("Cerca operatori"), { target: { value: "nessuno" } });
    expect(await screen.findByText("Nessun operatore trovato")).toBeInTheDocument();
  });

  test("opens the operator requested by URL and ignores unknown ones", async () => {
    twoOperators();
    window.history.replaceState(null, "", "/gaia/users/operatori-cruscotto?operatorId=wc-2");
    try {
      const requested = render(<Page />);
      const panel = within(await screen.findByRole("dialog", { name: "Scheda di Antonio Piras" }));
      expect(await panel.findByRole("link", { name: "Gestisci utente GAIA" })).toHaveAttribute("href", "/gaia/users?userId=8");
      expect(panel.getByRole("link", { name: "Gestisci in Operazioni" })).toHaveAttribute("href", "/operazioni/operatori?operatorId=wc-2");
      requested.unmount();
      window.history.replaceState(null, "", "/gaia/users/operatori-cruscotto?operatorId=missing");
      render(<Page />);
      await screen.findByRole("button", { name: "Apri la scheda di Mario Rossi" });
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    } finally {
      window.history.replaceState(null, "", "/");
    }
  });

  test("handles missing session and empty operator lists", async () => {
    mocks.token.mockReturnValue(null);
    const view = render(<Page />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Sessione scaduta: accedi di nuovo.");
    expect(mocks.current).not.toHaveBeenCalled();
    view.unmount();
    mocks.token.mockReturnValue("token");
    mocks.operators.mockResolvedValue({});
    render(<Page />);
    await screen.findByText("Nessun operatore trovato");
  });

  test.each([new Error("Sessione fallita"), "failed"])("reports base errors without crashing", async (failure) => {
    mocks.current.mockRejectedValue(failure);
    render(<Page />);
    expect(await screen.findByRole("alert")).toHaveTextContent(failure instanceof Error ? failure.message : "Errore caricamento cruscotto operatori");
  });

  test("paginates catalogs and accepts a missing total", async () => {
    mocks.operators.mockResolvedValueOnce({ items: [operator()], total: 2 }).mockResolvedValue({ items: [], total: 2 });
    mocks.devices.mockResolvedValueOnce({ items: [device()], total: 2 }).mockResolvedValue({ items: [], total: 2 });
    const view = render(<Page />);
    await screen.findByRole("button", { name: "Apri la scheda di Mario Rossi" });
    expect(mocks.operators).toHaveBeenCalledWith({ page: "2", page_size: "100" });
    expect(mocks.devices).toHaveBeenCalledWith("token", { page: 2, pageSize: 100 });
    view.unmount();
    mocks.operators.mockReset().mockResolvedValue({ items: [operator()] });
    render(<Page />);
    await screen.findByRole("button", { name: "Apri la scheda di Mario Rossi" });
    expect(mocks.operators).toHaveBeenCalledTimes(1);
  });

  test.each([[], ["accessi"], ["presenze"], ["rete"]])("does not fetch inaccessible domains: %s", async (...modules: string[]) => {
    mocks.current.mockResolvedValue({ role: "viewer", enabled_modules: modules });
    render(<Page />);
    const panel = await openOperator();
    const summary = await openTab(panel, "Riepilogo");
    const has = (key: string) => modules.includes(key);
    expect(mocks.users.mock.calls.length > 0).toBe(has("accessi"));
    expect(mocks.collaborators.mock.calls.length > 0).toBe(has("presenze"));
    expect(mocks.devices.mock.calls.length > 0).toBe(has("rete"));
    expect(summary.queryByText("Il tuo profilo non ha accesso agli utenti GAIA.") === null).toBe(has("accessi"));
    expect(summary.queryByText("Senza giornaliere")).not.toBeInTheDocument();
    expect((await openTab(panel, "Giornaliere")).queryByText("Il tuo profilo non ha accesso al modulo Giornaliere.") === null).toBe(has("presenze"));
    expect((await openTab(panel, "Rete")).queryByText("Il tuo profilo non ha accesso al modulo Rete.") === null).toBe(has("rete"));
  });

  test("ignores base requests resolved or failed after unmount", async () => {
    for (const mock of [mocks.current, mocks.operators]) {
      for (const outcome of ["resolve", "reject"]) {
        let settle!: () => void;
        mock.mockImplementationOnce(() => new Promise((resolve, reject) => {
          settle = () => (outcome === "resolve" ? resolve({ role: "admin", enabled_modules: [], items: [], total: 0 }) : reject(new Error("tardi")));
        }));
        const view = render(<Page />);
        await waitFor(() => expect(settle).toBeTypeOf("function"));
        view.unmount();
        await act(async () => settle());
      }
    }
    expect(mocks.detail).not.toHaveBeenCalled();
  });
});

describe("operator drawer", () => {
  test("preserves canonical mappings, presence, network and vehicle summaries", async () => {
    render(<Page />);
    const panel = await openOperator();
    const summary = await openTab(panel, "Riepilogo");
    expect(summary.getByRole("region", { name: "Da verificare" })).toHaveTextContent("Navigazione bloccata (1)");
    expect(summary.getByText("127.0.0.1")).toBeVisible();
    expect(summary.getAllByRole("listitem").slice(1).map((item) => item.querySelector("p")?.textContent)).toEqual([
      "Navigazione in rete", "Giornaliere", "Rifornimento", "Accesso a GAIA", "Uso di un mezzo",
    ]);

    const presenze = await openTab(panel, "Giornaliere");
    expect(mocks.summary).toHaveBeenCalledWith("token", "inaz-1", expect.stringMatching(/^\d{4}-\d{2}-01$/), expect.any(String));
    for (const text of ["Ferie", "Saldo 1h 00m", "Fruito -0h 30m", "INAZ-99", "1"]) expect(presenze.getByText(text)).toBeVisible();
    expect(presenze.getByRole("link", { name: "Apri le giornaliere" })).toHaveAttribute("href", "/presenze/collaboratori/inaz-1");

    const vehicles = await openTab(panel, "Mezzi");
    expect(vehicles.getAllByText("Mezzo sintetico")).toHaveLength(2);
    for (const text of ["CARD", "12,5 km", "10 L"]) expect(vehicles.getAllByText(text)[0]).toBeVisible();

    const network = await openTab(panel, "Rete");
    for (const text of ["Telefono tecnico", "10.0.0.1 · Android", "2 KB", "1 KB", "Peer"]) expect(network.getByText(text)).toBeVisible();

    const assets = await openTab(panel, "Dotazioni");
    expect(await assets.findByText("0 dotazioni")).toBeVisible();
    expect(mocks.assets).toHaveBeenCalledWith(7);
    await closeDrawer(panel);
  });

  test("uses only canonical GAIA identity and isolates Dotazioni permission failures", async () => {
    mocks.assets.mockRejectedValue(new Error("Permesso Dotazioni insufficiente"));
    render(<Page />);
    const panel = await openOperator();
    const assets = await openTab(panel, "Dotazioni");
    expect(await assets.findByRole("alert")).toHaveTextContent("Permesso Dotazioni insufficiente");
    expect(mocks.assets).toHaveBeenCalledWith(7);
    expect(mocks.assets).not.toHaveBeenCalledWith(100);
    expect((await openTab(panel, "Rete")).getByText("Telefono tecnico")).toBeVisible();
  });

  test("switches custody by the detail canonical identity and discards stale responses", async () => {
    twoOperators();
    let resolveOldAssets!: (value: unknown) => void;
    const heldAsset = { id: "asset-2", asset_code: "RAD-02", name: "Radio Antonio", asset_type: "radio",
      assigned_org_unit_name: "Nord", is_active: true, effective_status: "in_use",
      current_custody: { holder_name: "Antonio Piras", taken_at: "2026-10-01T07:15:00Z" } };
    mocks.assets.mockImplementation((identifier) => identifier === 7
      ? new Promise((resolve) => { resolveOldAssets = resolve; })
      : Promise.resolve({ items: [heldAsset], total: 1 }));
    render(<Page />);
    const first = await openOperator();
    await waitFor(() => expect(mocks.assets).toHaveBeenCalledWith(7));
    await closeDrawer(first);
    const assets = await openTab(await openOperator("Antonio Piras"), "Dotazioni");
    expect(await assets.findByRole("link", { name: "RAD-02 · Radio Antonio" })).toHaveAttribute("href", "/dotazioni/assets/asset-2");
    expect(mocks.assets.mock.calls.filter(([identifier]) => identifier === 7)).toHaveLength(1);
    await act(async () => resolveOldAssets({ items: [{ ...heldAsset, asset_code: "OLD", name: "Vecchio bene" }], total: 1 }));
    expect(screen.queryByText("OLD · Vecchio bene")).not.toBeInTheDocument();
  });

  test("does not infer identity from names, email or equal namespace identifiers", async () => {
    const unlinked = operator({ gaia_user_id: null });
    mocks.operators.mockResolvedValue({ items: [unlinked], total: 1 });
    mocks.devices.mockResolvedValue({ items: [device({ assigned_user_id: null })], total: 1 });
    mocks.collaborators.mockResolvedValue([{ id: "inaz-1", application_user_id: null, name: "Mario Rossi" }]);
    mocks.detail.mockResolvedValue(detail(unlinked, { current_fuel_cards: [], recent_usage_sessions: [], recent_fuel_logs: [] }));
    render(<Page />);
    const panel = await openOperator();
    const summary = await openTab(panel, "Riepilogo");
    expect(summary.getByText(/Nessun utente GAIA collegato/)).toBeInTheDocument();
    expect(summary.getByText("Nessuna attività registrata.")).toBeInTheDocument();
    expect(summary.queryByRole("link", { name: "Gestisci utente GAIA" })).not.toBeInTheDocument();
    expect((await openTab(panel, "Giornaliere")).getByText(/Nessun collaboratore delle giornaliere/)).toBeInTheDocument();
    expect((await openTab(panel, "Rete")).getByText(/Nessun dispositivo di rete assegnato/)).toBeInTheDocument();
    expect((await openTab(panel, "Dotazioni")).getByText(/Identità GAIA non collegata/)).toBeInTheDocument();
    const vehicles = await openTab(panel, "Mezzi");
    for (const text of ["Nessuna carta assegnata.", "Nessun uso registrato.", "Nessun rifornimento registrato."]) expect(vehicles.getByText(text)).toBeInTheDocument();
    expect(mocks.summary).not.toHaveBeenCalled();
    expect(mocks.assets).not.toHaveBeenCalled();
  });

  test("aggregates peers and daily records across pages", async () => {
    const clean = { detail_anomalies: [], detail_error: null, detail_status: null, stato: null };
    mocks.records.mockResolvedValueOnce({ items: [clean, { ...clean, detail_error: "error" }, { ...clean, detail_status: "Anomalia" }, { ...clean, detail_status: "ok", stato: "anomalo" }], total: 9 })
      .mockResolvedValue({ items: [], total: 9 });
    const traffic = { total_events: 1, blocked_events: 0, allowed_events: 1, bytes_in: 100, bytes_out: 0,
      top_peers: [{ label: "", ip_address: "10.0.0.9", events_count: 1, bytes_in: 100, bytes_out: 0 },
        { label: "Autodoc", ip_address: "10.0.0.8", events_count: 2, bytes_in: 0, bytes_out: 0 }], recent_events: [] };
    mocks.devices.mockResolvedValue({ items: [device({ traffic_summary: traffic }), device({ id: 2, operating_system: null, device_type: "tablet", traffic_summary: traffic })], total: 2 });
    render(<Page />);
    const panel = await openOperator();
    const network = await openTab(panel, "Rete");
    expect(mocks.records).toHaveBeenCalledWith("token", expect.objectContaining({ page: 2 }));
    expect(network.getByText("10.0.0.1 · tablet")).toBeVisible();
    expect(network.getAllByText("200 B")).toHaveLength(2);
    expect(network.getByText("10.0.0.9")).toBeVisible();
    expect(network.getByText("4 eventi")).toBeVisible();
    expect(network.getByText("0 B")).toBeVisible();
    expect((await openTab(panel, "Giornaliere")).getByText("3")).toBeVisible();
  });

  test("tolerates sparse summaries and invalid dates or numbers", async () => {
    mocks.users.mockResolvedValue([{ id: 7, username: "mrossi", is_active: false, last_login_at: "invalid", last_login_ip: null }]);
    mocks.collaborators.mockResolvedValue([{ id: "inaz-1", application_user_id: 7, name: "Mario", employee_code: "", last_seen_at: null }]);
    mocks.devices.mockResolvedValue({ items: [device({ operating_system: null, device_type: null, traffic_summary: null })], total: 1 });
    mocks.summary.mockResolvedValue({ items: [{ id: "saldo", description: "Saldo incompleto", valid_from: "invalid", valid_to: null, saldo_minutes: null, fruito_minutes: undefined }, { id: "period", description: "Periodo", valid_from: null, saldo_minutes: 0, fruito_minutes: 0 }] });
    mocks.records.mockResolvedValue({ items: [], total: 0 });
    mocks.detail.mockResolvedValue(detail(operator(), { stats: { total_km_travelled: "invalid", total_liters: "" },
      current_fuel_cards: [{ id: "card", codice: null, pan: "PAN" }],
      recent_usage_sessions: [{ id: "s", vehicle_label: "Mezzo", started_at: null, km_travelled: undefined }],
      recent_fuel_logs: [{ id: "f", fueled_at: "invalid", vehicle_label: "Mezzo", liters: null, station_name: null }] }));
    render(<Page />);
    const panel = await openOperator();
    const summary = await openTab(panel, "Riepilogo");
    expect(summary.getByText("mrossi (inattivo)")).toBeVisible();
    expect(summary.getByText("Mai")).toBeVisible();
    expect(summary.getByText("Nessuna attività registrata.")).toBeVisible();
    expect((await openTab(panel, "Giornaliere")).getByText("invalid - —")).toBeVisible();
    expect((await openTab(panel, "Mezzi")).getByText("PAN")).toBeVisible();
    const network = await openTab(panel, "Rete");
    expect(network.getByText("10.0.0.1 · Tipo non rilevato")).toBeVisible();
    expect(network.getByText("Nessun sito rilevante.")).toBeVisible();
  });

  test("explains empty balances, large traffic and a linked user that no longer exists", async () => {
    mocks.users.mockResolvedValue([]);
    mocks.detail.mockResolvedValue(detail(operator(), { recent_fuel_logs: [{ id: "f", vehicle_label: null, fueled_at: "2026-10-01T09:00:00Z", liters: "1" }] }));
    mocks.summary.mockResolvedValue({ items: [] });
    mocks.devices.mockResolvedValue({ items: [device({ resolved_label: null, traffic_summary: { total_events: 0, blocked_events: 0, allowed_events: 0, bytes_in: 150 * 1024 ** 2 + 5000, bytes_out: 0, top_peers: [], recent_events: [] } })], total: 1 });
    mocks.operators.mockResolvedValue({ items: [operator({ enabled: false })], total: 1 });
    render(<Page />);
    const panel = await openOperator();
    const summary = await openTab(panel, "Riepilogo");
    expect(summary.getByText("L'utente GAIA collegato non è più disponibile.")).toBeVisible();
    expect(summary.queryByText("Da verificare")).not.toBeInTheDocument();
    expect(panel.getByText("Disabilitato")).toBeVisible();
    expect((await openTab(panel, "Giornaliere")).getByText("Nessun saldo disponibile per il mese corrente.")).toBeVisible();
    expect((await openTab(panel, "Rete")).getByText("150 MB")).toBeVisible();
    expect(panel.getByText("10.0.0.1")).toBeVisible();
  });

  test.each([new Error("Dettaglio fallito"), "failed"])("reports detail errors separately", async (failure) => {
    mocks.detail.mockRejectedValue(failure);
    render(<Page />);
    const panel = await openOperator();
    expect(await panel.findByRole("alert")).toHaveTextContent(failure instanceof Error ? failure.message : "Errore caricamento dettaglio operatore");
    expect(panel.queryByRole("tab")).not.toBeInTheDocument();
  });

  test("does not apply a late detail response to another selected operator", async () => {
    twoOperators();
    let resolveDetail!: (value: unknown) => void;
    mocks.detail.mockImplementation((identifier) => identifier === "wc-2"
      ? new Promise((resolve) => { resolveDetail = resolve; }) : Promise.resolve(detail()));
    render(<Page />);
    const pending = await openOperator("Antonio Piras");
    expect(pending.getByText("Caricamento scheda...")).toBeInTheDocument();
    await closeDrawer(pending);
    const panel = await openOperator();
    await panel.findByRole("tab", { name: "Riepilogo" });
    await act(async () => resolveDetail(detail(another)));
    expect(panel.getByRole("heading", { name: "Mario Rossi" })).toBeInTheDocument();
    expect(mocks.assets).not.toHaveBeenCalledWith(8);
  });
});
