import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import OperatoriCruscottoPage from "@/app/gaia/users/operatori-cruscotto/page";

const mocks = vi.hoisted(() => ({
  token: vi.fn(),
  currentUser: vi.fn(),
  summary: vi.fn(),
  devices: vi.fn(),
  users: vi.fn(),
  collaborators: vi.fn(),
  records: vi.fn(),
  operators: vi.fn(),
  detail: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ getStoredAccessToken: mocks.token }));
vi.mock("@/lib/api", () => ({
  getCurrentUser: mocks.currentUser,
  getPresenzeCollaboratorSummary: mocks.summary,
  getNetworkDevices: mocks.devices,
  listAllApplicationUsers: mocks.users,
  listAllPresenzeCollaborators: mocks.collaborators,
  listPresenzeDailyRecords: mocks.records,
}));
vi.mock("@/features/operazioni/api/client", () => ({
  getOperators: mocks.operators,
  getOperatorDetail: mocks.detail,
}));
vi.mock("@/features/dotazioni/OperatorAssets", () => ({
  OperatorAssets: ({ userId }: { userId: number | null }) => <p>{`asset-user-${userId}`}</p>,
}));
vi.mock("@/components/app/protected-page", () => ({
  ProtectedPage: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

type Deferred<T> = { promise: Promise<T>; resolve: (value: T) => void; reject: (error: unknown) => void };
function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const operator = (id: string, wc_id: number, extra: Record<string, unknown>) => ({
  id, wc_id, username: null, email: null, first_name: null, last_name: null, tax: null, role: null,
  enabled: true, gaia_user_id: null, current_fuel_cards: [], ...extra,
});
const user = (id: number, extra: Record<string, unknown>) => ({
  id, username: `user${id}`, email: null, full_name: null, is_active: true, last_login_at: null,
  last_login_ip: null, login_count: 0, enabled_modules: [], ...extra,
});
const traffic = (extra: Record<string, unknown>) => ({
  blocked_events: 0, allowed_events: 0, bytes_in: 0, bytes_out: 0, total_events: 0, top_peers: [], recent_events: [], ...extra,
});
const peer = (label: string, ip_address: string, events_count: number, bytes_in: number, bytes_out: number) =>
  ({ label, ip_address, events_count, bytes_in, bytes_out });
const device = (id: string, assigned_user_id: number | null, extra: Record<string, unknown>) => ({
  id, assigned_user_id, resolved_label: `Device ${id}`, ip_address: `10.0.0.${id.length}`, operating_system: null,
  device_type: null, traffic_summary: null, ...extra,
});
const stats = (extra: Record<string, unknown>) => ({
  usage_sessions_count: null, total_km_travelled: null, fuel_cards_count: null, total_liters: null, fuel_logs_count: null, ...extra,
});
const detailFor = (op: { gaia_user_id: unknown }, extra: Record<string, unknown> = {}) => ({
  operator: op, stats: stats({}), current_fuel_cards: [], recent_fuel_logs: [], recent_usage_sessions: [], ...extra,
});

const opA = operator("a", 1, {
  first_name: "Anna", last_name: "Bianchi", username: "abianchi", email: "a@x.it", tax: "TAXA", role: "capo_squadra",
  gaia_user_id: 10, current_fuel_cards: [{ id: "fc" }],
});
const opB = operator("b", 2, { username: "  ", enabled: false, current_fuel_cards: undefined });
const opC = operator("c", 3, { email: "c@x.it", role: "", gaia_user_id: 20 });
const opD = operator("d", 4, { gaia_user_id: 30 });
const opE = operator("e", 5, { username: "zeta", gaia_user_id: 40, current_fuel_cards: [{ id: "fe" }] });

const users = [
  user(10, {
    full_name: "Anna GAIA", email: "anna@gaia.it", last_login_at: "2026-10-10T08:00:00Z", last_login_ip: "10.1.1.1",
    login_count: 4, enabled_modules: ["accessi", "rete"],
  }),
  user(20, { is_active: false }),
  user(40, {}),
];
const collaborators = [
  { id: "c10", application_user_id: 10, employee_code: "E10", name: "Bianchi Anna", last_seen_at: "2026-10-12T07:00:00Z" },
  { id: "c30", application_user_id: 30, employee_code: null, name: "Collab D", last_seen_at: "not-a-date" },
  { id: "c40", application_user_id: 40, employee_code: "E40", name: "Zeta", last_seen_at: null },
  { id: "cx", application_user_id: null, employee_code: "X", name: "Orfano", last_seen_at: null },
];
const networkDevices = [
  device("1", 10, {
    operating_system: "Android",
    traffic_summary: traffic({
      blocked_events: 2, allowed_events: 5, bytes_in: 1500, bytes_out: 600, total_events: 7,
      top_peers: [peer("site.it", "1.1.1.1", 3, 100, 50), peer("", "2.2.2.2", 1, 0, 0)],
      recent_events: [
        { observed_at: "2026-10-01T09:00:00Z", peer_label: "old.it" },
        { observed_at: "2026-10-13T09:00:00Z", peer_label: "site.it" },
      ],
    }),
  }),
  device("22", 10, { device_type: "phone" }),
  device("333", 10, { traffic_summary: traffic({ top_peers: [peer("site.it", "1.1.1.1", 2, 30, 20), peer("x.it", "3.3.3.3", 5, 40, 10)] }) }),
  device("4444", null, {}),
  device("55555", 40, { traffic_summary: traffic({ recent_events: [{ observed_at: "2026-10-02T09:00:00Z", peer_label: null }] }) }),
];
const records = [
  { detail_anomalies: ["x"], detail_error: null, detail_status: null, stato: null },
  { detail_anomalies: [], detail_error: "errore", detail_status: null, stato: null },
  { detail_anomalies: [], detail_error: null, detail_status: "Anomalia", stato: null },
  { detail_anomalies: [], detail_error: null, detail_status: null, stato: "ANOM" },
  { detail_anomalies: [], detail_error: null, detail_status: "ok", stato: null },
];
const summaryItems = [
  { id: "s1", description: "Ferie", valid_from: "2026-10-01", valid_to: "bad-date", saldo_minutes: -75, fruito_minutes: null },
  { id: "s2", description: "ROL", valid_from: "2026-10-02", valid_to: null, saldo_minutes: 30, fruito_minutes: 5 },
  { id: "s3", description: "Mensile", valid_from: null, valid_to: null, saldo_minutes: null, fruito_minutes: 0 },
];
const details: Record<string, unknown> = {
  a: detailFor(opA, {
    stats: stats({ usage_sessions_count: 3, total_km_travelled: "12.5", fuel_cards_count: 2, total_liters: "40", fuel_logs_count: 2 }),
    current_fuel_cards: [{ id: "k1", codice: "FC1", pan: "PAN1" }, { id: "k2", codice: null, pan: "PAN2" }],
    recent_usage_sessions: [{ id: 1, vehicle_label: "Panda", started_at: "2026-10-11T10:00:00Z", km_travelled: 7, status: "closed" }],
    recent_fuel_logs: [
      { id: 1, vehicle_label: "Ducato", fueled_at: "2026-10-09T10:00:00Z", liters: "20.5", station_name: null },
      { id: 2, vehicle_label: "Ducato", fueled_at: "2026-10-08T10:00:00Z", liters: null, station_name: "Eni" },
    ],
  }),
  b: detailFor(opB),
  c: detailFor(opC, { stats: stats({ total_liters: "abc", total_km_travelled: "" }) }),
  d: detailFor(opD),
  e: detailFor(opE),
};

function setupFull(role = "admin") {
  mocks.currentUser.mockResolvedValue({ role, enabled_modules: [] });
  mocks.operators.mockImplementation(async ({ page }: { page: string }) =>
    page === "1" ? { items: [opA, opB], total: 6 } : page === "2" ? { items: [opC, opD, opE] } : { items: [] });
  mocks.users.mockResolvedValue(users);
  mocks.collaborators.mockResolvedValue(collaborators);
  mocks.devices.mockImplementation(async (_token: string, { page }: { page: number }) =>
    page === 1 ? { items: networkDevices.slice(0, 3), total: 5 } : { items: networkDevices.slice(3), total: 5 });
  mocks.summary.mockImplementation(async (_t: string, id: string) => ({ items: id === "c10" ? summaryItems : [] }));
  mocks.records.mockImplementation(async (_t: string, { collaboratorId, page }: { collaboratorId: string; page: number }) => {
    if (collaboratorId !== "c10") return { items: [], total: 9 };
    return page === 1 ? { items: records.slice(0, 2), total: 5 } : { items: records.slice(2), total: 5 };
  });
  mocks.detail.mockImplementation(async (id: string) => details[id]);
}

const operatorList = () => screen.getByText("Ricerca e triage rapido sugli operatori caricati.").closest("article") as HTMLElement;
const rowButtons = () => within(operatorList()).getAllByRole("button").filter((item) => item.className.includes("w-full"));
const heading = () => screen.getByRole("heading", { level: 3 });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-15T12:00:00Z"));
  Object.values(mocks).forEach((mock) => mock.mockReset());
  mocks.token.mockReturnValue("tok");
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Cruscotto operatori", () => {
  test("senza sessione non chiama le API", async () => {
    mocks.token.mockReturnValue(null);
    render(<OperatoriCruscottoPage />);
    expect(await screen.findByText("Sessione non disponibile.")).toBeTruthy();
    expect(screen.getByText("Nessun operatore trovato")).toBeTruthy();
    expect(screen.getByText("Seleziona un operatore")).toBeTruthy();
    expect(mocks.currentUser).not.toHaveBeenCalled();
  });

  test.each([
    { error: new Error("utente ko"), text: "utente ko" },
    { error: "boom", text: "Errore caricamento cruscotto operatori" },
  ])("errore di caricamento base: $text", async ({ error, text }) => {
    mocks.currentUser.mockRejectedValue(error);
    render(<OperatoriCruscottoPage />);
    expect(await screen.findByText(text)).toBeTruthy();
  });

  test("utente senza moduli e nessun operatore", async () => {
    mocks.currentUser.mockResolvedValue({ role: "operator", enabled_modules: [] });
    mocks.operators.mockResolvedValue({});
    render(<OperatoriCruscottoPage />);
    expect(await screen.findByText("Nessun operatore trovato")).toBeTruthy();
    expect(mocks.operators).toHaveBeenCalledWith({ page: "1", page_size: "100" });
    expect(mocks.users).not.toHaveBeenCalled();
    expect(mocks.collaborators).not.toHaveBeenCalled();
    expect(mocks.devices).not.toHaveBeenCalled();
    expect(screen.getByText("ottobre 2026", { exact: false })).toBeTruthy();
  });

  test("lista, ordinamento, flag, filtri e ricerca", async () => {
    setupFull("super_admin");
    render(<OperatoriCruscottoPage />);
    await waitFor(() => expect(rowButtons()).toHaveLength(5));
    expect(rowButtons().map((item) => item.textContent)).toEqual([
      "C@c@x.itSenza ruolo4GAIAAccount GAIA inattivo",
      "OP  Senza ruolo3Operatore disabilitato",
      "O4Operatore 4Senza ruolo2GAIAGiornaliereNessun device rete",
      "ABAnna Bianchicapo squadra1GAIAGiornaliereReteMezzi2 eventi rete bloccati",
      "ZEzetaSenza ruolookGAIAGiornaliereReteMezziNessuna anomalia immediata rilevata.",
    ]);
    expect(mocks.operators).toHaveBeenCalledTimes(2);
    expect(mocks.devices).toHaveBeenCalledWith("tok", { page: 2, pageSize: 100 });
    const scopes: Array<[string, string[]]> = [
      ["Con anomalie", ["c", "b", "d", "a"]],
      ["Con rete", ["a", "e"]],
      ["Con giornaliere", ["d", "a", "e"]],
      ["Tutti", ["c", "b", "d", "a", "e"]],
    ];
    for (const [label, expected] of scopes) {
      fireEvent.click(within(operatorList()).getByRole("button", { name: label }));
      await waitFor(() => expect(rowButtons()).toHaveLength(expected.length));
    }
    const input = screen.getByPlaceholderText("Cerca nome, username, matricola, CF");
    for (const [query, count] of [["E10", 1], ["taxa", 1], ["anna gaia", 1], ["user20", 1], ["nessuno", 0]] as const) {
      fireEvent.change(input, { target: { value: query } });
      await waitFor(() => expect(within(operatorList()).queryAllByRole("button").filter((b) => b.className.includes("w-full"))).toHaveLength(count));
    }
    expect(screen.getByText("Rivedi ricerca o filtri del cruscotto.")).toBeTruthy();
    expect(screen.getByText("Seleziona un operatore")).toBeTruthy();
  });

  test("schede di dettaglio con accesso completo", async () => {
    setupFull();
    const pendingC = deferred<unknown>();
    render(<OperatoriCruscottoPage />);
    await screen.findByText("asset-user-10");
    expect(heading().textContent).toBe("Anna Bianchi");
    expect(screen.getByText("Operatore attivo")).toBeTruthy();
    expect(screen.getByText("2 blocchi rete")).toBeTruthy();
    expect(screen.getByText("anna@gaia.it")).toBeTruthy();
    expect(screen.getAllByText("IP 10.1.1.1")).toHaveLength(2);
    expect(screen.getByText("accessi, rete")).toBeTruthy();
    expect(screen.getByText("Anna GAIA")).toBeTruthy();
    expect(screen.getByText("Attivo")).toBeTruthy();
    expect(screen.getAllByText("Matricola E10")).toHaveLength(2);
    expect(screen.getByText("4 giornate anomale nel mese")).toBeTruthy();
    expect(screen.getByText("01/10/2026 - bad-date")).toBeTruthy();
    expect(screen.getByText("02/10/2026 - —")).toBeTruthy();
    expect(screen.getByText("Saldo -1h 15m")).toBeTruthy();
    expect(screen.getByText("Fruito —")).toBeTruthy();
    expect(screen.getByText("Saldo 0h 30m")).toBeTruthy();
    expect(screen.getByText("Apri dettaglio giornaliere").getAttribute("href")).toBe("/presenze/collaboratori/c10");
    expect(screen.getByText("2.1 KB")).toBeTruthy();
    expect(screen.getByText("Android", { exact: false }).textContent).toBe("10.0.0.1 · Android");
    expect(screen.getByText("10.0.0.2 · phone")).toBeTruthy();
    expect(screen.getByText("10.0.0.3 · Tipo non rilevato")).toBeTruthy();
    expect(screen.getByText("7 eventi")).toBeTruthy();
    expect(screen.getAllByText("0 eventi")).toHaveLength(2);
    expect(screen.getByText("200 B")).toBeTruthy();
    expect(screen.getByText("50 B")).toBeTruthy();
    expect(screen.getByText("0 B")).toBeTruthy();
    expect(screen.getByText("2.2.2.2")).toBeTruthy();
    expect(screen.getByText("FC1")).toBeTruthy();
    expect(screen.getByText("PAN2")).toBeTruthy();
    expect(screen.getByText("Totale km 12,5 km")).toBeTruthy();
    expect(screen.getByText("7 km · closed")).toBeTruthy();
    expect(screen.getByText("20,5 L · stazione n/d")).toBeTruthy();
    expect(screen.getByText("— · Eni")).toBeTruthy();
    const timeline = screen.getByText("Timeline unificata").closest("article") as HTMLElement;
    expect(within(timeline).getAllByText(/^Ultim[oa] /).map((item) => item.textContent)).toEqual([
      "Ultimo evento rete", "Ultima presenza giornaliere", "Ultima sessione mezzo", "Ultimo login GAIA", "Ultimo rifornimento",
    ]);
    expect(within(timeline).getByText("site.it")).toBeTruthy();
    expect(within(timeline).getByText("IP 10.1.1.1")).toBeTruthy();
    expect(within(timeline).getByText("Panda")).toBeTruthy();


    mocks.detail.mockImplementation(async (id: string) => (id === "c" ? pendingC.promise : details[id]));
    fireEvent.click(rowButtons()[0]);
    expect(await screen.findByText("Caricamento scheda operatore.")).toBeTruthy();
    pendingC.resolve(details.c);
    await screen.findByText("asset-user-20");
    expect(heading().textContent).toBe("c@x.it");
    expect(screen.getByText("Account GAIA inattivo", { selector: "span" })).toBeTruthy();
    expect(screen.getByText("Senza mapping giornaliere")).toBeTruthy();
    expect(screen.getByText("Nessun collaboratore giornaliere collegato a questo operatore.")).toBeTruthy();
    expect(screen.getByText("Nessun dispositivo rete assegnato a questo operatore.")).toBeTruthy();
    expect(screen.getByText("Nessuna fuel card assegnata.")).toBeTruthy();
    expect(screen.getByText("Nessun dato mezzi disponibile.")).toBeTruthy();
    expect(screen.getByText("Nessuna timeline disponibile per questo operatore.")).toBeTruthy();
    expect(screen.getByText("Nessun modulo")).toBeTruthy();
    expect(screen.getByText("IP non disponibile")).toBeTruthy();
    expect(screen.getByText("Non attivo")).toBeTruthy();
    expect(screen.getAllByText("— riforniti")).toHaveLength(1);

    fireEvent.click(rowButtons()[2]);
    await screen.findByText("asset-user-30");
    expect(screen.getByText("Nessun riepilogo giornaliere disponibile per il mese corrente.")).toBeTruthy();
    expect(screen.getByText("Non collegato")).toBeTruthy();
    expect(screen.getByText("Nessun utente GAIA")).toBeTruthy();
    expect(screen.getByText("Nessun login registrato")).toBeTruthy();
    const timelineD = screen.getByText("Timeline unificata").closest("article") as HTMLElement;
    expect(within(timelineD).getByText("Nessun mapping giornaliere")).toBeTruthy();
    expect(mocks.records).toHaveBeenCalledWith("tok", expect.objectContaining({ collaboratorId: "c30", dateFrom: "2026-10-01", dateTo: "2026-10-31" }));

    fireEvent.click(rowButtons()[4]);
    await screen.findByText("asset-user-40");
    const timelineE = screen.getByText("Timeline unificata").closest("article") as HTMLElement;
    expect(within(timelineE).getByText("Nessun evento rete")).toBeTruthy();
    expect(screen.getByText("Nessun peer rilevante disponibile.")).toBeTruthy();

    fireEvent.click(rowButtons()[1]);
    await screen.findByText("asset-user-null");
    expect(screen.getByText("Operatore disabilitato", { selector: "span" })).toBeTruthy();
    expect(screen.getByText("Senza ruolo · WC 2")).toBeTruthy();
  });

  test.each([
    { modules: [], gaia: true, presenze: true, network: true },
    { modules: ["presenze", "rete", "accessi"], gaia: false, presenze: false, network: false },
  ])("permessi per utente non admin $modules", async ({ modules, gaia, presenze, network }) => {
    setupFull();
    mocks.currentUser.mockResolvedValue({ role: "operator", enabled_modules: modules });
    render(<OperatoriCruscottoPage />);
    await screen.findByText("Timeline unificata");
    const texts = [
      "Il tuo profilo non ha accesso al modulo Accessi: il riepilogo sessioni GAIA non e disponibile.",
      "Il tuo profilo non ha accesso al modulo Giornaliere.",
      "Il tuo profilo non ha accesso al modulo Rete.",
    ];
    [gaia, presenze, network].forEach((expected, index) => expect(Boolean(screen.queryByText(texts[index]))).toBe(expected));
    expect(mocks.summary).toHaveBeenCalledTimes(presenze ? 0 : 1);
  });

  test.each([
    { error: new Error("dettaglio ko"), text: "dettaglio ko" },
    { error: "boom", text: "Errore caricamento dettaglio operatore" },
  ])("errore di dettaglio: $text", async ({ error, text }) => {
    setupFull();
    mocks.detail.mockRejectedValue(error);
    render(<OperatoriCruscottoPage />);
    expect(await screen.findByText(text)).toBeTruthy();
    expect(screen.queryByText("Timeline unificata")).toBeNull();
  });

  test.each([
    { step: "currentUser", outcome: "resolve" },
    { step: "currentUser", outcome: "reject" },
    { step: "operators", outcome: "resolve" },
    { step: "detail", outcome: "resolve" },
    { step: "detail", outcome: "reject" },
    { step: "summary", outcome: "resolve" },
  ])("smontaggio durante $step ($outcome) non aggiorna lo stato", async ({ step, outcome }) => {
    setupFull();
    const pending = deferred<unknown>();
    const target = { currentUser: mocks.currentUser, operators: mocks.operators, detail: mocks.detail, summary: mocks.summary }[step]!;
    target.mockReturnValue(pending.promise);
    if (step === "summary") mocks.detail.mockResolvedValue(details.a);
    const { unmount } = render(<OperatoriCruscottoPage />);
    await waitFor(() => expect(target).toHaveBeenCalled());
    unmount();
    const value = step === "currentUser" ? { role: "admin", enabled_modules: [] } : step === "operators" ? { items: [] } : step === "summary" ? { items: [] } : details.c;
    if (outcome === "resolve") pending.resolve(value);
    else pending.reject(new Error("tardi"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mocks.detail.mock.calls.length).toBeLessThanOrEqual(1);
  });
});
