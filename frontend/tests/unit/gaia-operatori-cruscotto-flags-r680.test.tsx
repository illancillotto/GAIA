import type { ReactNode } from "react";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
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
  OperatorAssets: () => null,
}));
vi.mock("@/components/app/protected-page", () => ({
  ProtectedPage: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

const FUEL = [{ id: "fc" }];
const user = (id: number, is_active: boolean) => ({
  id, username: `user${id}`, email: null, full_name: null, is_active, last_login_at: null,
  last_login_ip: null, login_count: 0, enabled_modules: [],
});
const collaborator = (application_user_id: number) => ({
  id: `c${application_user_id}`, application_user_id, employee_code: null, name: "Collab", last_seen_at: null,
});
const device = (id: string, assigned_user_id: number, blocked: number | null) => ({
  id, assigned_user_id, resolved_label: `Device ${id}`, ip_address: "10.0.0.1", operating_system: null, device_type: null,
  traffic_summary: blocked === null ? null : {
    blocked_events: blocked, allowed_events: 0, bytes_in: 0, bytes_out: 0, total_events: 0, top_peers: [], recent_events: [],
  },
});

type FlagCase = {
  name: string;
  operator: Record<string, unknown>;
  users?: ReturnType<typeof user>[];
  collaborators?: ReturnType<typeof collaborator>[];
  devices?: ReturnType<typeof device>[];
  score: string;
  firstFlag: string;
  badges: string;
};

const linked = { gaia_user_id: 10, current_fuel_cards: FUEL };
const healthy = { users: [user(10, true)], collaborators: [collaborator(10)], devices: [device("1", 10, 0)] };

const cases: FlagCase[] = [
  { name: "nessuna anomalia", operator: linked, ...healthy, score: "ok", firstFlag: "Nessuna anomalia immediata rilevata.", badges: "GAIAGiornaliereReteMezzi" },
  { name: "operatore disabilitato", operator: { ...linked, enabled: false }, ...healthy, score: "1", firstFlag: "Operatore disabilitato", badges: "GAIAGiornaliereReteMezzi" },
  { name: "non collegato (null)", operator: { gaia_user_id: null, current_fuel_cards: FUEL }, ...healthy, score: "1", firstFlag: "Non collegato a GAIA", badges: "Mezzi" },
  {
    name: "id 0 trattato come non collegato ma con lookup sulle mappe",
    operator: { gaia_user_id: 0, current_fuel_cards: FUEL },
    users: [user(0, false)], collaborators: [collaborator(0)], devices: [device("1", 0, 0)],
    score: "2", firstFlag: "Non collegato a GAIA", badges: "GiornaliereReteMezzi",
  },
  {
    name: "id 0 con utente attivo e senza mapping",
    operator: { gaia_user_id: 0, current_fuel_cards: FUEL },
    users: [user(0, true)],
    score: "1", firstFlag: "Non collegato a GAIA", badges: "Mezzi",
  },
  { name: "account GAIA inattivo", operator: linked, ...healthy, users: [user(10, false)], score: "1", firstFlag: "Account GAIA inattivo", badges: "GAIAGiornaliereReteMezzi" },
  { name: "utente GAIA assente dalla mappa", operator: linked, ...healthy, users: [], score: "ok", firstFlag: "Nessuna anomalia immediata rilevata.", badges: "GAIAGiornaliereReteMezzi" },
  { name: "nessun mapping giornaliere", operator: linked, ...healthy, collaborators: [], score: "1", firstFlag: "Nessun mapping giornaliere", badges: "GAIAReteMezzi" },
  { name: "nessun device rete", operator: linked, ...healthy, devices: [], score: "1", firstFlag: "Nessun device rete", badges: "GAIAGiornaliereMezzi" },
  {
    name: "eventi bloccati sommati sui device, traffic_summary null vale 0",
    operator: linked, ...healthy, devices: [device("1", 10, 2), device("2", 10, null), device("3", 10, 1)],
    score: "1", firstFlag: "3 eventi rete bloccati", badges: "GAIAGiornaliereReteMezzi",
  },
  { name: "fuel card vuote", operator: { gaia_user_id: 10, current_fuel_cards: [] }, ...healthy, score: "1", firstFlag: "Nessuna fuel card", badges: "GAIAGiornaliereRete" },
  { name: "fuel card assenti", operator: { gaia_user_id: 10, current_fuel_cards: undefined }, ...healthy, score: "1", firstFlag: "Nessuna fuel card", badges: "GAIAGiornaliereRete" },
  {
    name: "ordine: inattivo prima di mapping, device, blocchi e fuel card",
    operator: { gaia_user_id: 10, current_fuel_cards: [] }, users: [user(10, false)], collaborators: [], devices: [],
    score: "4", firstFlag: "Account GAIA inattivo", badges: "GAIA",
  },
  {
    name: "ordine: mapping prima di blocchi e fuel card",
    operator: { gaia_user_id: 10, current_fuel_cards: [] }, users: [user(10, true)], collaborators: [], devices: [device("1", 10, 5)],
    score: "3", firstFlag: "Nessun mapping giornaliere", badges: "GAIARete",
  },
  {
    name: "ordine: blocchi prima della fuel card",
    operator: { gaia_user_id: 10, current_fuel_cards: [] }, ...healthy, devices: [device("1", 10, 5)],
    score: "2", firstFlag: "5 eventi rete bloccati", badges: "GAIAGiornaliereRete",
  },
  {
    name: "ordine: disabilitato prima di non collegato",
    operator: { enabled: false, gaia_user_id: null, current_fuel_cards: [] },
    score: "3", firstFlag: "Operatore disabilitato", badges: "",
  },
];

const operatorList = () => screen.getByText("Ricerca e triage rapido sugli operatori caricati.").closest("article") as HTMLElement;
const rowButtons = () => within(operatorList()).queryAllByRole("button").filter((item) => item.className.includes("w-full"));

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset());
  mocks.token.mockReturnValue("tok");
  mocks.currentUser.mockResolvedValue({ role: "admin", enabled_modules: [] });
  mocks.summary.mockResolvedValue({ items: [] });
  mocks.records.mockResolvedValue({ items: [], total: 0 });
});
afterEach(() => cleanup());

describe("Cruscotto operatori: flag di salute per operatore", () => {
  test.each(cases)("$name", async ({ operator, users = [], collaborators = [], devices = [], score, firstFlag, badges }) => {
    const item = {
      id: "op", wc_id: 1, username: "mrossi", email: null, first_name: "Mario", last_name: "Rossi", tax: null, role: null,
      enabled: true, gaia_user_id: null, current_fuel_cards: [], ...operator,
    };
    mocks.operators.mockResolvedValue({ items: [item], total: 1 });
    mocks.users.mockResolvedValue(users);
    mocks.collaborators.mockResolvedValue(collaborators);
    mocks.devices.mockResolvedValue({ items: devices, total: devices.length });
    mocks.detail.mockResolvedValue({
      operator: item, stats: {}, current_fuel_cards: [], recent_fuel_logs: [], recent_usage_sessions: [],
    });

    render(<OperatoriCruscottoPage />);
    await waitFor(() => expect(rowButtons()).toHaveLength(1));
    expect(rowButtons()[0].textContent).toBe(`MRMario RossiSenza ruolo${score}${badges}${firstFlag}`);
  });
});
