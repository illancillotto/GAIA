import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import {
  useOperatorCruscottoBaseLoad,
  useSelectedOperatorBundle,
  useSelectedOperatorTimeline,
  type OperatorCruscottoState,
  type OperatorHealthRows,
  type SelectedOperatorMetrics,
} from "@/app/gaia/users/operatori-cruscotto/use-operatori-cruscotto";

const mocks = vi.hoisted(() => ({
  token: vi.fn(), current: vi.fn(), users: vi.fn(), collaborators: vi.fn(), summary: vi.fn(),
  detail: vi.fn(), operators: vi.fn(), devices: vi.fn(), records: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ getStoredAccessToken: mocks.token }));
vi.mock("@/lib/api", () => ({
  getCurrentUser: mocks.current, listAllApplicationUsers: mocks.users,
  listAllPresenzeCollaborators: mocks.collaborators, getPresenzeCollaboratorSummary: mocks.summary,
}));
vi.mock("@/features/operazioni/api/client", () => ({ getOperatorDetail: mocks.detail }));
vi.mock("@/app/gaia/users/operatori-cruscotto/operatori-cruscotto-format", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  listAllOperators: mocks.operators, listAllNetworkDevices: mocks.devices,
  listAllPresenzeRecordsForCollaborator: mocks.records,
}));

type Call = [string, unknown];

function recorder(calls: Call[], throwOn?: Call) {
  const setter = (name: string) => vi.fn((value: unknown) => {
    calls.push([name, typeof value === "function" ? "<updater>" : value]);
    if (throwOn && throwOn[0] === name && Object.is(throwOn[1], value)) throw new Error("setter");
  });
  return {
    setToken: setter("setToken"), setCurrentUser: setter("setCurrentUser"), setOperators: setter("setOperators"),
    setUsers: setter("setUsers"), setCollaborators: setter("setCollaborators"), setDevices: setter("setDevices"),
    setIsLoading: setter("setIsLoading"), setLoadError: setter("setLoadError"),
    setSelectedOperatorId: setter("setSelectedOperatorId"), setSelectedBundle: setter("setSelectedBundle"),
    setDetailLoading: setter("setDetailLoading"), setDetailError: setter("setDetailError"),
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

// Error il cui getter `message` lancia: fa lanciare il catch stesso.
function errorWithThrowingMessage() {
  const error = new Error("ignorato");
  Object.defineProperty(error, "message", { get: () => { throw new Error("getter"); } });
  return error;
}

// Cattura i rifiuti non gestiti (il loader rilancia dal catch) senza farli segnalare a vitest.
async function captureUnhandledRejections(action: () => Promise<void>) {
  const previous = process.listeners("unhandledRejection");
  const captured: unknown[] = [];
  const capture = (reason: unknown) => { captured.push(reason); };
  process.removeAllListeners("unhandledRejection");
  process.on("unhandledRejection", capture);
  try {
    await action();
    await flush();
  } finally {
    process.off("unhandledRejection", capture);
    previous.forEach((listener) => process.on("unhandledRejection", listener as (...args: unknown[]) => void));
  }
  return captured.map((reason) => (reason instanceof Error ? reason.message : String(reason)));
}
const admin = { role: "admin", enabled_modules: [] };

beforeEach(() => {
  vi.resetAllMocks();
  mocks.token.mockReturnValue("tok");
  mocks.current.mockResolvedValue(admin);
  mocks.operators.mockResolvedValue([{ id: "op-1" }]);
  mocks.users.mockResolvedValue(["user"]);
  mocks.collaborators.mockResolvedValue(["collaborator"]);
  mocks.devices.mockResolvedValue(["device"]);
});

describe("useOperatorCruscottoBaseLoad setter sequence", () => {
  function run(throwOn?: Call) {
    const calls: Call[] = [];
    const view = renderHook(() => useOperatorCruscottoBaseLoad({ token: "tok", ...recorder(calls, throwOn) } as unknown as OperatorCruscottoState));
    return { calls, view };
  }

  test("setLoadError che lancia sul successo: il catch registra l errore e il finally chiude il caricamento", async () => {
    const { calls } = run(["setLoadError", null]);
    const expected: Call[] = [
      ["setToken", "tok"], ["setIsLoading", true], ["setCurrentUser", admin], ["setOperators", [{ id: "op-1" }]],
      ["setUsers", ["user"]], ["setCollaborators", ["collaborator"]], ["setDevices", ["device"]],
      ["setSelectedOperatorId", "<updater>"], ["setLoadError", null], ["setLoadError", "setter"], ["setIsLoading", false],
    ];
    await waitFor(() => expect(calls).toEqual(expected));
    await flush();
    expect(calls).toEqual(expected);
  });

  test("catch che lancia: il finally chiude comunque il caricamento", async () => {
    mocks.current.mockRejectedValue(errorWithThrowingMessage());
    let calls: Call[] = [];
    const rejections = await captureUnhandledRejections(async () => {
      calls = run().calls;
      await waitFor(() => expect(calls).toEqual([["setToken", "tok"], ["setIsLoading", true], ["setIsLoading", false]]));
    });
    expect(calls).toEqual([["setToken", "tok"], ["setIsLoading", true], ["setIsLoading", false]]);
    expect(rejections).toEqual(["getter"]);
  });

  test("catch con getter che lancia dopo lo smontaggio: nessun setter e nessuna valutazione del messaggio", async () => {
    const pending = deferred<unknown>();
    mocks.current.mockReturnValue(pending.promise);
    let calls: Call[] = [];
    const rejections = await captureUnhandledRejections(async () => {
      const view = run();
      calls = view.calls;
      view.view.unmount();
      pending.reject(errorWithThrowingMessage());
      await flush();
    });
    expect(calls).toEqual([["setToken", "tok"], ["setIsLoading", true]]);
    expect(rejections).toEqual([]);
  });

  const cases: Array<{ name: string; arrange: () => void; expected: Call[] }> = [
    {
      name: "successo",
      arrange: () => undefined,
      expected: [
        ["setToken", "tok"], ["setIsLoading", true], ["setCurrentUser", admin], ["setOperators", [{ id: "op-1" }]],
        ["setUsers", ["user"]], ["setCollaborators", ["collaborator"]], ["setDevices", ["device"]],
        ["setSelectedOperatorId", "<updater>"], ["setLoadError", null], ["setIsLoading", false],
      ],
    },
    {
      name: "errore non Error sulla sessione",
      arrange: () => mocks.current.mockRejectedValue("x"),
      expected: [["setToken", "tok"], ["setIsLoading", true], ["setLoadError", "Errore caricamento cruscotto operatori"], ["setIsLoading", false]],
    },
    {
      name: "errore Error sui cataloghi",
      arrange: () => mocks.devices.mockRejectedValue(new Error("boom")),
      expected: [["setToken", "tok"], ["setIsLoading", true], ["setCurrentUser", admin], ["setLoadError", "boom"], ["setIsLoading", false]],
    },
  ];

  test.each(cases)("$name", async ({ arrange, expected }) => {
    arrange();
    const { calls } = run();
    await waitFor(() => expect(calls).toEqual(expected));
    await flush();
    expect(calls).toEqual(expected);
  });

  const cancelled: Array<{ name: string; stage: "session" | "catalogs"; outcome: "resolve" | "reject"; expected: Call[] }> = [
    { name: "smontato in attesa della sessione, poi risolta", stage: "session", outcome: "resolve", expected: [["setToken", "tok"], ["setIsLoading", true]] },
    { name: "smontato in attesa della sessione, poi rifiutata", stage: "session", outcome: "reject", expected: [["setToken", "tok"], ["setIsLoading", true]] },
    { name: "smontato in attesa dei cataloghi, poi risolti", stage: "catalogs", outcome: "resolve", expected: [["setToken", "tok"], ["setIsLoading", true], ["setCurrentUser", admin]] },
    { name: "smontato in attesa dei cataloghi, poi rifiutati", stage: "catalogs", outcome: "reject", expected: [["setToken", "tok"], ["setIsLoading", true], ["setCurrentUser", admin]] },
  ];

  test.each(cancelled)("$name", async ({ stage, outcome, expected }) => {
    const pending = deferred<unknown>();
    (stage === "session" ? mocks.current : mocks.operators).mockReturnValue(pending.promise);
    const { calls, view } = run();
    if (stage === "catalogs") await waitFor(() => expect(mocks.operators).toHaveBeenCalledTimes(1));
    view.unmount();
    if (outcome === "resolve") pending.resolve(stage === "session" ? admin : []);
    else pending.reject(new Error("tardi"));
    await flush();
    await flush();
    expect(calls).toEqual(expected);
  });
});

describe("useSelectedOperatorBundle setter sequence", () => {
  const collaborator = { id: "inaz-1", application_user_id: 7 };
  const gaiaUser = { id: 7 };
  const rows = {
    collaboratorByUserId: new Map([[7, collaborator]]),
    gaiaUserMap: new Map([[7, gaiaUser]]),
    devicesByUserId: new Map([[7, ["device"]]]),
    healthRows: [],
  } as unknown as OperatorHealthRows;
  const detail = { operator: { gaia_user_id: 7 } };

  function run(token: string | null = "tok", throwOn?: Call) {
    const calls: Call[] = [];
    const state = {
      token, selectedOperatorId: "op-1", presenzeAccessEnabled: true,
      monthBounds: { start: "2026-11-01", end: "2026-11-30", label: "" }, ...recorder(calls, throwOn),
    } as unknown as OperatorCruscottoState;
    const view = renderHook(() => useSelectedOperatorBundle(state, rows));
    return { calls, view };
  }

  beforeEach(() => {
    mocks.detail.mockResolvedValue(detail);
    mocks.summary.mockResolvedValue({ items: ["saldo"] });
    mocks.records.mockResolvedValue(["day"]);
  });

  test("senza token azzera il bundle e non chiama le API", async () => {
    const { calls } = run(null);
    await flush();
    expect(calls).toEqual([["setSelectedBundle", null]]);
    expect(mocks.detail).not.toHaveBeenCalled();
  });

  const cases: Array<{ name: string; arrange: () => void; expected: Call[] }> = [
    {
      name: "successo con giornaliere",
      arrange: () => undefined,
      expected: [
        ["setDetailLoading", true],
        ["setSelectedBundle", { detail, collaborator, presenzeSummary: ["saldo"], presenzeRecords: ["day"], gaiaUser, devices: ["device"] }],
        ["setDetailError", null], ["setDetailLoading", false],
      ],
    },
    {
      name: "errore non Error sul dettaglio",
      arrange: () => mocks.detail.mockRejectedValue("x"),
      expected: [["setDetailLoading", true], ["setDetailError", "Errore caricamento dettaglio operatore"], ["setDetailLoading", false]],
    },
    {
      name: "errore Error sulle giornaliere",
      arrange: () => mocks.records.mockRejectedValue(new Error("boom")),
      expected: [["setDetailLoading", true], ["setDetailError", "boom"], ["setDetailLoading", false]],
    },
  ];

  test.each(cases)("$name", async ({ arrange, expected }) => {
    arrange();
    const { calls } = run();
    await waitFor(() => expect(calls).toEqual(expected));
    await flush();
    expect(calls).toEqual(expected);
    expect(mocks.detail).toHaveBeenCalledWith("op-1");
  });

  test("setDetailError che lancia sul successo: il catch registra l errore e il finally chiude il caricamento", async () => {
    const { calls } = run("tok", ["setDetailError", null]);
    const expected: Call[] = [
      ["setDetailLoading", true],
      ["setSelectedBundle", { detail, collaborator, presenzeSummary: ["saldo"], presenzeRecords: ["day"], gaiaUser, devices: ["device"] }],
      ["setDetailError", null], ["setDetailError", "setter"], ["setDetailLoading", false],
    ];
    await waitFor(() => expect(calls).toEqual(expected));
    await flush();
    expect(calls).toEqual(expected);
  });

  test("catch che lancia: il finally chiude comunque il caricamento del dettaglio", async () => {
    mocks.detail.mockRejectedValue(errorWithThrowingMessage());
    let calls: Call[] = [];
    const rejections = await captureUnhandledRejections(async () => {
      calls = run().calls;
      await waitFor(() => expect(calls).toEqual([["setDetailLoading", true], ["setDetailLoading", false]]));
    });
    expect(calls).toEqual([["setDetailLoading", true], ["setDetailLoading", false]]);
    expect(rejections).toEqual(["getter"]);
  });

  test("catch con getter che lancia dopo lo smontaggio del dettaglio: nessun setter e nessuna valutazione", async () => {
    const pending = deferred<unknown>();
    mocks.detail.mockReturnValue(pending.promise);
    let calls: Call[] = [];
    const rejections = await captureUnhandledRejections(async () => {
      const view = run();
      calls = view.calls;
      view.view.unmount();
      pending.reject(errorWithThrowingMessage());
      await flush();
    });
    expect(calls).toEqual([["setDetailLoading", true]]);
    expect(rejections).toEqual([]);
  });

  test("argomenti delle chiamate giornaliere", async () => {
    const { calls } = run();
    await waitFor(() => expect(calls).toHaveLength(4));
    expect(mocks.summary).toHaveBeenCalledWith("tok", "inaz-1", "2026-11-01", "2026-11-30");
    expect(mocks.records).toHaveBeenCalledWith("tok", "inaz-1", "2026-11-01", "2026-11-30");
  });

  const cancelled: Array<{ name: string; stage: "detail" | "presenze"; outcome: "resolve" | "reject" }> = [
    { name: "smontato in attesa del dettaglio, poi risolto", stage: "detail", outcome: "resolve" },
    { name: "smontato in attesa del dettaglio, poi rifiutato", stage: "detail", outcome: "reject" },
    { name: "smontato in attesa delle giornaliere, poi risolte", stage: "presenze", outcome: "resolve" },
    { name: "smontato in attesa delle giornaliere, poi rifiutate", stage: "presenze", outcome: "reject" },
  ];

  test.each(cancelled)("$name", async ({ stage, outcome }) => {
    const pending = deferred<unknown>();
    (stage === "detail" ? mocks.detail : mocks.records).mockReturnValue(pending.promise);
    const { calls, view } = run();
    if (stage === "presenze") await waitFor(() => expect(mocks.records).toHaveBeenCalledTimes(1));
    view.unmount();
    if (outcome === "resolve") pending.resolve(stage === "detail" ? detail : []);
    else pending.reject(new Error("tardi"));
    await flush();
    await flush();
    expect(calls).toEqual([["setDetailLoading", true]]);
  });
});

describe("useSelectedOperatorTimeline", () => {
  const selectedRow = { selectedRow: {} } as unknown as SelectedOperatorMetrics;

  function timeline(bundle: unknown) {
    const { result } = renderHook(() => useSelectedOperatorTimeline({ selectedBundle: bundle } as unknown as OperatorCruscottoState, selectedRow));
    return result.current.timelineRows;
  }

  test("tutte le sorgenti presenti, ordinate per data decrescente", () => {
    expect(timeline({
      gaiaUser: { last_login_at: "2026-10-01T08:00:00Z", last_login_ip: "127.0.0.1" },
      collaborator: { last_seen_at: "2026-10-01T09:30:00Z", employee_code: "INAZ-99" },
      detail: {
        recent_fuel_logs: [{ fueled_at: "2026-10-01T09:00:00Z", vehicle_label: "Mezzo A" }],
        recent_usage_sessions: [{ started_at: "2026-10-01T07:00:00Z", vehicle_label: "Mezzo B" }],
      },
      devices: [
        { traffic_summary: null },
        { traffic_summary: { recent_events: [{ observed_at: "2026-10-01T10:00:00Z", peer_label: "Vecchio" }, { observed_at: "2026-10-01T11:00:00Z", peer_label: "Peer" }] } },
      ],
    })).toEqual([
      { label: "Ultimo evento rete", value: "2026-10-01T11:00:00Z", meta: "Peer" },
      { label: "Ultima presenza giornaliere", value: "2026-10-01T09:30:00Z", meta: "Matricola INAZ-99" },
      { label: "Ultimo rifornimento", value: "2026-10-01T09:00:00Z", meta: "Mezzo A" },
      { label: "Ultimo login GAIA", value: "2026-10-01T08:00:00Z", meta: "IP 127.0.0.1" },
      { label: "Ultima sessione mezzo", value: "2026-10-01T07:00:00Z", meta: "Mezzo B" },
    ]);
  });

  const sparse: Array<{ name: string; bundle: unknown; expected: unknown[] }> = [
    {
      name: "sorgenti assenti, nulle o vuote escluse",
      bundle: {
        gaiaUser: null,
        collaborator: { last_seen_at: null, employee_code: null },
        detail: { recent_fuel_logs: [], recent_usage_sessions: [{ started_at: "2026-10-02T07:00:00Z", vehicle_label: null }] },
        devices: [{ traffic_summary: { recent_events: [{ observed_at: "", peer_label: "Vuoto" }] } }],
      },
      expected: [{ label: "Ultima sessione mezzo", value: "2026-10-02T07:00:00Z", meta: "Nessuna sessione mezzo" }],
    },
    {
      name: "utente GAIA senza login e collaboratore assente",
      bundle: {
        gaiaUser: { last_login_at: null, last_login_ip: null },
        collaborator: null,
        detail: { recent_fuel_logs: [{ fueled_at: "2026-10-03T07:00:00Z", vehicle_label: null }], recent_usage_sessions: [] },
        devices: [],
      },
      expected: [{ label: "Ultimo rifornimento", value: "2026-10-03T07:00:00Z", meta: "Nessun rifornimento" }],
    },
    {
      name: "evento rete senza etichetta",
      bundle: {
        gaiaUser: null, collaborator: null,
        detail: { recent_fuel_logs: [], recent_usage_sessions: [] },
        devices: [{ traffic_summary: { recent_events: [{ observed_at: "2026-10-04T07:00:00Z", peer_label: null }] } }],
      },
      expected: [{ label: "Ultimo evento rete", value: "2026-10-04T07:00:00Z", meta: "Nessun evento rete" }],
    },
  ];

  test.each(sparse)("$name", ({ bundle, expected }) => {
    expect(timeline(bundle)).toEqual(expected);
  });

  test("senza bundle la timeline e vuota", () => {
    expect(timeline(null)).toEqual([]);
  });
});
