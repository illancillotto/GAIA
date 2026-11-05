import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import MiniAppBozzePage from "@/app/operazioni/miniapp/bozze/page";
import type { DraftRecord } from "@/features/operazioni/utils/offline-drafts";

const mocks = vi.hoisted(() => ({
  createReport: vi.fn(),
  startActivity: vi.fn(),
  stopActivity: vi.fn(),
  deleteDraft: vi.fn(),
  getAllDrafts: vi.fn(),
  getPendingCount: vi.fn(),
  markDraftPending: vi.fn(),
  updateDraftSyncStatus: vi.fn(),
}));

vi.mock("@/features/operazioni/api/client", () => ({
  createReport: mocks.createReport,
  startActivity: mocks.startActivity,
  stopActivity: mocks.stopActivity,
}));

vi.mock("@/features/operazioni/utils/offline-drafts", () => ({
  deleteDraft: mocks.deleteDraft,
  getAllDrafts: mocks.getAllDrafts,
  getPendingCount: mocks.getPendingCount,
  markDraftPending: mocks.markDraftPending,
  updateDraftSyncStatus: mocks.updateDraftSyncStatus,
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
    children: () => ReactNode;
  }) => (
    <section>
      <h1>{title}</h1>
      <p>{description}</p>
      <p data-testid="module-breadcrumb">{breadcrumb}</p>
      {children()}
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

let store: DraftRecord[] = [];
let online = true;

function makeDraft(overrides: Partial<DraftRecord> & { id: string }): DraftRecord {
  return {
    type: "report",
    data: {},
    createdAt: "2026-10-01T08:00:00.000Z",
    updatedAt: "2026-10-01T08:00:00.000Z",
    syncStatus: "draft",
    ...overrides,
  };
}

function setOnline(value: boolean) {
  online = value;
  act(() => {
    window.dispatchEvent(new Event(value ? "online" : "offline"));
  });
}

function draftCard(label: string): HTMLElement {
  const card = screen.getByText(label, { selector: "p.text-sm.font-semibold" }).closest("div.rounded-\\[24px\\]");
  if (!(card instanceof HTMLElement)) {
    throw new Error(`card not found for ${label}`);
  }
  return card;
}

async function waitForLoads(count: number) {
  await waitFor(() => expect(mocks.getPendingCount).toHaveBeenCalledTimes(count));
  await act(async () => {
    await Promise.resolve();
  });
  expect(screen.queryByText("Caricamento bozze in corso.")).not.toBeInTheDocument();
}

beforeEach(() => {
  vi.clearAllMocks();
  store = [];
  online = true;
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => online });
  mocks.getAllDrafts.mockImplementation(async () => store.map((draft) => ({ ...draft })));
  mocks.getPendingCount.mockImplementation(async () => store.filter((draft) => draft.syncStatus === "pending").length);
  mocks.deleteDraft.mockImplementation(async (id: string) => {
    store = store.filter((draft) => draft.id !== id);
  });
  mocks.markDraftPending.mockImplementation(async (id: string) => {
    store = store.map((draft) => (draft.id === id ? { ...draft, syncStatus: "pending" } : draft));
  });
  mocks.updateDraftSyncStatus.mockImplementation(async (id: string, status: "synced" | "error", message?: string) => {
    store = store.map((draft) => (draft.id === id ? { ...draft, syncStatus: status, syncError: message } : draft));
  });
  mocks.createReport.mockResolvedValue({});
  mocks.startActivity.mockResolvedValue({});
  mocks.stopActivity.mockResolvedValue({});
});

afterEach(() => {
  Reflect.deleteProperty(window.navigator, "onLine");
});

describe("MiniAppBozzePage (R327 characterization)", () => {
  test("shows the loading state, then the empty queue and the manual no-op feedback", async () => {
    render(<MiniAppBozzePage />);

    expect(screen.getByRole("heading", { name: "Bozze locali" })).toBeInTheDocument();
    expect(screen.getByTestId("module-breadcrumb")).toHaveTextContent("Mini-app");
    expect(screen.getByText("Caricamento bozze in corso.")).toBeInTheDocument();

    await waitForLoads(1);

    expect(screen.getByText("Nessuna bozza salvata")).toBeInTheDocument();
    expect(screen.getByText("Coda pulita")).toBeInTheDocument();
    expect(screen.getByText("Non risultano bozze in attesa di sincronizzazione.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Torna alla Mini-App" })).toHaveAttribute("href", "/operazioni/miniapp");
    expect(screen.getByRole("link", { name: "Dashboard Operazioni" })).toHaveAttribute("href", "/operazioni");

    fireEvent.click(screen.getByRole("button", { name: "Sincronizza coda" }));
    expect(await screen.findByText("Non ci sono bozze in attesa da sincronizzare.")).toBeInTheDocument();
    expect(mocks.markDraftPending).not.toHaveBeenCalled();
    expect(mocks.getPendingCount).toHaveBeenCalledTimes(1);
  });

  test("purges synced drafts before reading the visible queue", async () => {
    store = [
      makeDraft({ id: "s1", syncStatus: "synced" }),
      makeDraft({ id: "d1", syncStatus: "draft" }),
      makeDraft({ id: "s2", syncStatus: "synced" }),
    ];

    render(<MiniAppBozzePage />);
    await waitForLoads(1);

    expect(mocks.deleteDraft.mock.calls).toEqual([["s1"], ["s2"]]);
    expect(mocks.getAllDrafts).toHaveBeenCalledTimes(2);
    expect(screen.getAllByRole("button", { name: "Elimina" })).toHaveLength(1);
  });

  test("reads the queue twice without deleting anything when no draft is synced (R1152)", async () => {
    store = [
      makeDraft({ id: "d1", syncStatus: "draft" }),
      makeDraft({ id: "p1", syncStatus: "pending" }),
      makeDraft({ id: "e1", syncStatus: "error" }),
    ];

    render(<MiniAppBozzePage />);
    await waitForLoads(1);

    expect(mocks.deleteDraft).not.toHaveBeenCalled();
    expect(mocks.getAllDrafts).toHaveBeenCalledTimes(2);
    expect(screen.getAllByRole("button", { name: "Elimina" })).toHaveLength(3);
  });

  test("counts every failed draft when the whole manual queue fails (R1152)", async () => {
    store = [
      makeDraft({ id: "p1", type: "report", syncStatus: "pending", data: { n: 1 } }),
      makeDraft({ id: "e1", type: "report", syncStatus: "error", data: { n: 2 } }),
    ];
    mocks.createReport.mockRejectedValue(new Error("ko"));

    render(<MiniAppBozzePage />);
    await waitForLoads(1);
    fireEvent.click(screen.getByRole("button", { name: "Sincronizza coda" }));
    await waitForLoads(3);

    await waitFor(() => expect(screen.getByText("0 bozze sincronizzate, 2 con errore.")).toBeInTheDocument());
    expect(screen.getByText("2 bozze non sincronizzate. Verifica i dettagli nella coda.")).toBeInTheDocument();
    expect(mocks.createReport.mock.calls).toEqual([[{ n: 1 }], [{ n: 2 }]]);
    expect(mocks.deleteDraft).not.toHaveBeenCalled();
  });

  test("falls back to an empty queue when local storage fails", async () => {
    mocks.getAllDrafts.mockRejectedValue(new Error("idb down"));

    render(<MiniAppBozzePage />);
    await waitForLoads(0);
    await waitFor(() => expect(screen.getByText("Nessuna bozza salvata")).toBeInTheDocument());

    expect(screen.getByText("Coda pulita")).toBeInTheDocument();
  });

  test("renders every draft status with labels, tones, metrics and actions", async () => {
    const synced = makeDraft({ id: "v1", type: "report", syncStatus: "synced" });
    store = [
      makeDraft({ id: "p1", type: "activity", syncStatus: "pending", syncError: "timeout" }),
      makeDraft({ id: "e1", type: "report", syncStatus: "error" }),
      makeDraft({ id: "d1", type: "report", syncStatus: "draft" }),
      makeDraft({ id: "x1", type: "report", syncStatus: "unknown" as DraftRecord["syncStatus"] }),
    ];
    mocks.getAllDrafts.mockImplementation(async () => [...store.map((draft) => ({ ...draft })), synced]);

    render(<MiniAppBozzePage />);
    await waitForLoads(1);

    expect(mocks.deleteDraft).toHaveBeenCalledWith("v1");
    expect(screen.getByText("Sincronizzazione in sospeso")).toBeInTheDocument();
    expect(
      screen.getByText("1 bozze restano in attesa di invio automatico appena la connessione torna disponibile."),
    ).toBeInTheDocument();

    const pendingBadge = screen.getByText("In attesa di sincronizzazione");
    expect(pendingBadge).toHaveClass("bg-amber-50", "text-amber-700");
    expect(screen.getByText("Errore di invio")).toHaveClass("bg-rose-50", "text-rose-700");
    expect(screen.getByText("Bozza locale")).toHaveClass("bg-gray-100", "text-gray-600");
    expect(screen.getByText("Sincronizzato")).toHaveClass("bg-emerald-50", "text-emerald-700");
    expect(screen.getByText("Attività")).toBeInTheDocument();
    expect(screen.getAllByText("Segnalazione")).toHaveLength(4);
    expect(screen.getByText(/· timeout$/)).toBeInTheDocument();

    const unknownBadges = Array.from(document.querySelectorAll("span.rounded-full")).filter(
      (element) => element.textContent === "",
    );
    expect(unknownBadges).toHaveLength(1);
    expect(unknownBadges[0]).toHaveClass("bg-gray-100", "text-gray-600");

    expect(screen.getAllByRole("button", { name: "Sincronizza" })).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: "Invia ora" })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Elimina" })).toHaveLength(5);

    const metric = (label: string) => screen.getByText(label).parentElement as HTMLElement;
    expect(within(metric("Bozze totali")).getByText("5")).toBeInTheDocument();
    expect(within(metric("Sincronizzate")).getByText("1")).toBeInTheDocument();
    expect(within(metric("Con errori")).getByText("1")).toBeInTheDocument();
  });

  test("syncs a report draft and shows per-draft progress while in flight", async () => {
    store = [
      makeDraft({ id: "d1", type: "report", syncStatus: "draft", data: { title: "Perdita" } }),
      makeDraft({ id: "p1", type: "activity", syncStatus: "pending", data: { action: "start" } }),
    ];
    const pendingReport = deferred<unknown>();
    mocks.createReport.mockReturnValue(pendingReport.promise);

    render(<MiniAppBozzePage />);
    await waitForLoads(1);

    fireEvent.click(screen.getByRole("button", { name: "Invia ora" }));
    await waitFor(() => expect(mocks.createReport).toHaveBeenCalledWith({ title: "Perdita" }));
    expect(mocks.markDraftPending).toHaveBeenCalledWith("d1");
    expect(screen.getByRole("button", { name: "Sincronizzazione..." })).toBeDisabled();

    await act(async () => {
      pendingReport.resolve({});
    });
    await waitForLoads(2);

    expect(screen.getByText("Bozza d1 sincronizzata correttamente.")).toBeInTheDocument();
    expect(mocks.deleteDraft).toHaveBeenCalledWith("d1");
    expect(screen.getByRole("button", { name: "Sincronizza coda" })).toBeEnabled();

    const pendingActivity = deferred<unknown>();
    mocks.startActivity.mockReturnValue(pendingActivity.promise);
    fireEvent.click(within(draftCard("Attività")).getByRole("button", { name: "Sincronizza" }));
    await waitFor(() => expect(mocks.startActivity).toHaveBeenCalledWith({ action: "start" }));
    expect(within(draftCard("Attività")).getByRole("button", { name: "Sincronizzazione..." })).toBeDisabled();
    await act(async () => {
      pendingActivity.resolve({});
    });
    await waitForLoads(3);
    expect(screen.getByText("Bozza p1 sincronizzata correttamente.")).toBeInTheDocument();
  });

  test("routes stop activities to stopActivity and other activities to startActivity", async () => {
    store = [
      makeDraft({ id: "a1", type: "activity", syncStatus: "draft", data: { action: "stop", activity_id: "act-9", note: "ok" } }),
      makeDraft({ id: "a2", type: "activity", syncStatus: "draft", data: { action: "stop", activity_id: 42 } }),
    ];

    render(<MiniAppBozzePage />);
    await waitForLoads(1);
    fireEvent.click(screen.getAllByRole("button", { name: "Invia ora" })[0]);
    await waitForLoads(2);

    expect(mocks.stopActivity).toHaveBeenCalledWith("act-9", { note: "ok" });
    expect(mocks.startActivity).not.toHaveBeenCalled();
    expect(screen.getAllByRole("button", { name: "Invia ora" })).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Invia ora" }));
    await waitForLoads(3);
    expect(mocks.startActivity).toHaveBeenCalledWith({ action: "stop", activity_id: 42 });
    expect(mocks.stopActivity).toHaveBeenCalledTimes(1);
  });

  test("deletes a draft and reloads the queue", async () => {
    store = [makeDraft({ id: "d1", type: "report", syncStatus: "draft" })];

    render(<MiniAppBozzePage />);
    await waitForLoads(1);
    fireEvent.click(screen.getByRole("button", { name: "Elimina" }));
    await waitForLoads(2);

    expect(mocks.deleteDraft).toHaveBeenCalledWith("d1");
    expect(screen.getByText("Nessuna bozza salvata")).toBeInTheDocument();
  });

  test("records sync failures with the error message or the default fallback", async () => {
    store = [makeDraft({ id: "r1", type: "report", syncStatus: "draft" })];
    mocks.createReport.mockRejectedValueOnce(new Error("Backend non raggiungibile"));

    render(<MiniAppBozzePage />);
    await waitForLoads(1);
    fireEvent.click(screen.getByRole("button", { name: "Invia ora" }));
    await waitForLoads(2);

    expect(mocks.updateDraftSyncStatus).toHaveBeenCalledWith("r1", "error", "Backend non raggiungibile");
    expect(screen.getByText("Backend non raggiungibile", { selector: "p.text-red-700" })).toBeInTheDocument();
    expect(screen.getByText(/· Backend non raggiungibile$/)).toBeInTheDocument();
    expect(mocks.deleteDraft).not.toHaveBeenCalled();

    mocks.createReport.mockRejectedValueOnce("plain failure");
    fireEvent.click(screen.getByRole("button", { name: "Sincronizza" }));
    await waitForLoads(3);
    expect(mocks.updateDraftSyncStatus).toHaveBeenLastCalledWith("r1", "error", "Errore sincronizzazione bozza");
    expect(screen.getByText("Errore sincronizzazione bozza", { selector: "p.text-red-700" })).toBeInTheDocument();
  });

  test("manually syncs pending and error drafts sequentially and summarizes the outcome", async () => {
    store = [
      makeDraft({ id: "p1", type: "report", syncStatus: "pending", data: { n: 1 } }),
      makeDraft({ id: "d1", type: "report", syncStatus: "draft", data: { n: 2 } }),
      makeDraft({ id: "e1", type: "report", syncStatus: "error", data: { n: 3 } }),
    ];
    mocks.createReport.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error("ko"));

    render(<MiniAppBozzePage />);
    await waitForLoads(1);
    fireEvent.click(screen.getByRole("button", { name: "Sincronizza coda" }));
    await waitForLoads(3);
    await waitFor(() => expect(screen.getByText("1 bozze sincronizzate, 1 con errore.")).toBeInTheDocument());

    expect(mocks.createReport.mock.calls).toEqual([[{ n: 1 }], [{ n: 3 }]]);
    expect(screen.getByText("1 bozze non sincronizzate. Verifica i dettagli nella coda.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Sincronizza coda" }));
    await waitForLoads(4);
    await waitFor(() => expect(screen.getByText("1 bozze sincronizzate.")).toBeInTheDocument());
    expect(screen.queryByText("1 bozze non sincronizzate. Verifica i dettagli nella coda.")).not.toBeInTheDocument();
    expect(mocks.createReport).toHaveBeenLastCalledWith({ n: 3 });
    expect(screen.getAllByRole("button", { name: "Invia ora" })).toHaveLength(1);
  });

  test("disables sync while offline and auto-syncs the queue when the connection returns", async () => {
    online = false;
    store = [
      makeDraft({ id: "p1", type: "report", syncStatus: "pending", data: { n: 1 } }),
      makeDraft({ id: "e1", type: "report", syncStatus: "error", data: { n: 2 } }),
      makeDraft({ id: "d1", type: "report", syncStatus: "draft", data: { n: 3 } }),
    ];
    const firstSync = deferred<unknown>();
    mocks.createReport.mockReturnValueOnce(firstSync.promise).mockRejectedValueOnce(new Error("ko"));

    render(<MiniAppBozzePage />);
    await waitForLoads(1);

    expect(screen.getByRole("button", { name: "Sincronizza coda" })).toBeDisabled();
    for (const button of screen.getAllByRole("button", { name: "Sincronizza" })) {
      expect(button).toBeDisabled();
    }
    expect(screen.getByRole("button", { name: "Invia ora" })).toBeDisabled();
    expect(screen.getAllByRole("button", { name: "Elimina" })[0]).toBeEnabled();

    setOnline(true);
    await waitFor(() => expect(mocks.createReport).toHaveBeenCalledTimes(1));
    // syncDraft clears the feedback right away, so the "Connessione ripristinata" notice is replaced in the same batch
    expect(screen.queryByText(/Connessione ripristinata/)).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Sincronizzazione..." })).toHaveLength(2);

    // a flap while the auto sync is in flight must not start a second run
    setOnline(false);
    setOnline(true);

    await act(async () => {
      firstSync.resolve({});
    });
    await waitForLoads(3);
    await waitFor(() =>
      expect(screen.getByText("Riconnessione completata: 1 bozze sincronizzate, 1 da ritentare.")).toBeInTheDocument(),
    );
    expect(mocks.createReport).toHaveBeenCalledTimes(2);
    expect(screen.getByText("1 bozze non sincronizzate. Verifica i dettagli nella coda.")).toBeInTheDocument();

    setOnline(false);
    setOnline(true);
    await waitForLoads(4);
    await waitFor(() => expect(screen.getByText("Riconnessione completata: 1 bozze sincronizzate.")).toBeInTheDocument());
    expect(screen.queryByText("1 bozze non sincronizzate. Verifica i dettagli nella coda.")).not.toBeInTheDocument();
  });

  test("does not auto-sync on reconnect when nothing is queued", async () => {
    online = false;
    store = [makeDraft({ id: "d1", type: "report", syncStatus: "draft" })];

    render(<MiniAppBozzePage />);
    await waitForLoads(1);
    setOnline(true);
    await act(async () => {
      await Promise.resolve();
    });

    expect(screen.getByRole("button", { name: "Invia ora" })).toBeEnabled();
    expect(mocks.markDraftPending).not.toHaveBeenCalled();
    expect(screen.queryByText(/Connessione ripristinata/)).not.toBeInTheDocument();
    expect(mocks.getPendingCount).toHaveBeenCalledTimes(1);
  });

  test("removes the connectivity listeners on unmount", async () => {
    const removeSpy = vi.spyOn(window, "removeEventListener");
    const { unmount } = render(<MiniAppBozzePage />);
    await waitForLoads(1);

    unmount();

    const removed = removeSpy.mock.calls.map(([type]) => type);
    expect(removed).toEqual(expect.arrayContaining(["online", "offline"]));
    removeSpy.mockRestore();
  });
});
