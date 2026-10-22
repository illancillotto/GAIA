import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import SyncPage from "@/app/nas-control/sync/page";
import type { SyncCapabilities, SyncJob, SyncRun } from "@/types/api";

const mockGetStoredAccessToken = vi.fn();
const mockGetSyncCapabilities = vi.fn();
const mockGetSyncRuns = vi.fn();
const mockGetSyncJobs = vi.fn();
const mockCreateSyncJob = vi.fn();
const mockRetrySyncJob = vi.fn();
const mockCancelSyncJob = vi.fn();
const protectedPageProps = vi.fn();

vi.mock("@/components/app/protected-page", () => ({
  ProtectedPage: ({
    children,
    title,
    description,
    breadcrumb,
    topbarActions,
  }: {
    children: ReactNode;
    title: string;
    description: string;
    breadcrumb: string;
    topbarActions: ReactNode;
  }) => {
    protectedPageProps({ title, description, breadcrumb });
    return (
      <>
        <div data-testid="topbar">{topbarActions}</div>
        {children}
      </>
    );
  },
}));

vi.mock("@/lib/auth", () => ({
  getStoredAccessToken: () => mockGetStoredAccessToken(),
}));

vi.mock("@/lib/api", () => ({
  getSyncCapabilities: (...args: unknown[]) => mockGetSyncCapabilities(...args),
  getSyncRuns: (...args: unknown[]) => mockGetSyncRuns(...args),
  getSyncJobs: (...args: unknown[]) => mockGetSyncJobs(...args),
  createSyncJob: (...args: unknown[]) => mockCreateSyncJob(...args),
  retrySyncJob: (...args: unknown[]) => mockRetrySyncJob(...args),
  cancelSyncJob: (...args: unknown[]) => mockCancelSyncJob(...args),
}));

const capabilities: SyncCapabilities = {
  ssh_configured: true,
  host: "nas.local",
  port: 22,
  username: "svc",
  timeout_seconds: 30,
  supports_live_sync: true,
  auth_mode: "key",
  retry_strategy: "exponential",
  retry_max_attempts: 3,
  retry_base_delay_seconds: 2,
  retry_max_delay_seconds: 60,
  retry_jitter_enabled: true,
  retry_jitter_ratio: 0.25,
  live_sync_profiles: ["quick", "full"],
  default_live_sync_profile: "quick",
};

function job(overrides: Partial<SyncJob>): SyncJob {
  return {
    id: 1,
    requested_by_user_id: 1,
    profile: "quick",
    trigger_type: "manual",
    status: "succeeded",
    snapshot_id: null,
    persisted_users: 0,
    persisted_groups: 0,
    persisted_shares: 0,
    persisted_permission_entries: 0,
    persisted_effective_permissions: 0,
    share_acl_pairs_used: 0,
    worker_log_path: null,
    worker_pid: null,
    attempt_count: 1,
    max_attempts: 3,
    source_label: null,
    error_detail: null,
    created_at: "2026-01-01T10:00:00Z",
    started_at: null,
    finished_at: null,
    ...overrides,
  };
}

const jobs: SyncJob[] = [
  job({
    id: 7,
    status: "succeeded",
    profile: "full",
    snapshot_id: 42,
    persisted_users: 11,
    persisted_shares: 5,
    source_label: "live",
    started_at: "2026-01-01T10:00:00Z",
    finished_at: "2026-01-01T10:00:02Z",
  }),
  job({ id: 6, status: "failed", error_detail: "boom", attempt_count: 3 }),
  job({ id: 5, status: "cancelled" }),
  job({ id: 4, status: "weird" }),
];

const runs: SyncRun[] = [
  {
    id: 1,
    snapshot_id: 42,
    mode: "full",
    trigger_type: "manual",
    status: "succeeded",
    attempts_used: 1,
    duration_ms: 500,
    initiated_by: null,
    source_label: "live",
    error_detail: null,
    started_at: "2026-01-01T10:00:00Z",
    completed_at: null,
  },
  {
    id: 2,
    snapshot_id: null,
    mode: "quick",
    trigger_type: "schedule",
    status: "pending",
    attempts_used: 0,
    duration_ms: null,
    initiated_by: null,
    source_label: null,
    error_detail: null,
    started_at: null,
    completed_at: null,
  },
];

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function tables() {
  return screen.getAllByRole("table");
}

function bodyRows(table: HTMLElement) {
  return within(table).getAllByRole("row").slice(1);
}

function cellTexts(row: HTMLElement) {
  return within(row).getAllByRole("cell").map((cell) => cell.textContent ?? "");
}

function metricValue(label: string) {
  return screen.getByText(label).nextElementSibling?.textContent;
}

function metricBySub(sub: string) {
  return screen.getByText(sub).previousElementSibling?.textContent;
}

function fullButton() {
  return within(screen.getByTestId("topbar")).getAllByRole("button")[0];
}

function quickButton() {
  return within(screen.getByTestId("topbar")).getAllByRole("button")[1];
}

async function renderLoaded() {
  const view = render(<SyncPage />);
  await waitFor(() => expect(mockGetSyncJobs).toHaveBeenCalledTimes(1));
  await screen.findByText("Run registrate");
  return view;
}

describe("SyncPage characterization (R342)", () => {
  beforeEach(() => {
    mockGetStoredAccessToken.mockReset().mockReturnValue("token");
    mockGetSyncCapabilities.mockReset().mockResolvedValue(capabilities);
    mockGetSyncRuns.mockReset().mockResolvedValue(runs);
    mockGetSyncJobs.mockReset().mockResolvedValue(jobs);
    mockCreateSyncJob.mockReset();
    mockRetrySyncJob.mockReset();
    mockCancelSyncJob.mockReset();
    protectedPageProps.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("renders capabilities, metrics, jobs and runs from the three parallel loads", async () => {
    await renderLoaded();

    expect(protectedPageProps).toHaveBeenLastCalledWith({
      title: "Sincronizzazione",
      description: "Controllo operativo del connector Synology, esecuzione manuale e storico delle run.",
      breadcrumb: "Panoramica",
    });
    expect(mockGetSyncCapabilities).toHaveBeenCalledWith("token");
    expect(mockGetSyncRuns).toHaveBeenCalledWith("token");
    expect(mockGetSyncJobs).toHaveBeenCalledWith("token");

    expect(metricValue("Host NAS")).toBe("nas.local");
    expect(screen.getByText("svc@nas.local:22")).toBeInTheDocument();
    expect(metricValue("Retry")).toBe("3");
    expect(screen.getByText("exponential · max 60s")).toBeInTheDocument();
    expect(screen.getAllByText("Jitter")).toHaveLength(2);
    expect(screen.getAllByText("Attivo")).toHaveLength(2);
    expect(screen.getAllByText("25%")).toHaveLength(2);
    expect(metricValue("Run registrate")).toBe("2");

    expect(screen.getByText("Configurato")).toBeInTheDocument();
    expect(screen.getByText("Autenticazione: key")).toBeInTheDocument();
    expect(screen.getByText("Disponibile")).toBeInTheDocument();
    expect(screen.getByText("Profili quick / full · Timeout 30s")).toBeInTheDocument();
    expect(screen.getByText("Base 2s")).toBeInTheDocument();
    expect(screen.queryByText("Ultimo aggiornamento")).not.toBeInTheDocument();
    expect(screen.queryByText("Capabilities non disponibili")).not.toBeInTheDocument();

    const [jobsTable, runsTable] = tables();
    const jobRows = bodyRows(jobsTable).map(cellTexts);
    expect(jobRows.map((row) => row[0])).toEqual(["#7", "#6", "#5", "#4"]);
    expect(jobRows[0].slice(2)).toEqual([
      "Completato",
      "2.0 s",
      "full",
      "manual",
      "live",
      "42",
      "Tentativi 1/3Nessun errore",
      "Riprova",
    ]);
    expect(jobRows[1].slice(2)).toEqual(["Errore", "—", "quick", "manual", "—", "—", "Tentativi 3/3boom", "Riprova"]);
    expect(jobRows[2][2]).toBe("Annullato");
    expect(jobRows[2][9]).toBe("Riprova");
    expect(jobRows[3][2]).toBe("Errore");
    expect(jobRows[3][9]).toBe("");

    const runRows = bodyRows(runsTable).map(cellTexts);
    expect(runRows[0].slice(1)).toEqual(["Completato", "500 ms", "full", "manual", "live", "42"]);
    expect(runRows[1]).toEqual(["—", "In coda", "—", "quick", "schedule", "—", "—"]);

    expect(fullButton()).toHaveTextContent("Full scan");
    expect(fullButton()).not.toBeDisabled();
    expect(quickButton()).toHaveTextContent("Sync rapida");
    expect(quickButton()).not.toBeDisabled();
  });

  test("renders disabled capability labels and empty tables", async () => {
    mockGetSyncCapabilities.mockResolvedValue({
      ...capabilities,
      ssh_configured: false,
      supports_live_sync: false,
      retry_jitter_enabled: false,
      retry_jitter_ratio: 0.104,
    });
    mockGetSyncRuns.mockResolvedValue([]);
    mockGetSyncJobs.mockResolvedValue([]);
    await renderLoaded();

    expect(screen.getAllByText("Disattivo")).toHaveLength(2);
    expect(screen.queryByText("Attivo")).not.toBeInTheDocument();
    expect(screen.getAllByText("10%")).toHaveLength(2);
    expect(screen.getByText("Non configurato")).toBeInTheDocument();
    expect(screen.getByText("Non disponibile")).toBeInTheDocument();
    expect(metricValue("Run registrate")).toBe("0");
    expect(screen.getByText("Nessun job registrato")).toBeInTheDocument();
    expect(screen.getByText("Nessuna run audit registrata")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  test("without a token no request is sent and the empty states are shown", async () => {
    mockGetStoredAccessToken.mockReturnValue(null);
    render(<SyncPage />);

    expect(await screen.findByText("Capabilities non disponibili")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Aggiorna" }));
    fireEvent.click(fullButton());
    fireEvent.click(quickButton());
    await act(async () => {});

    expect(mockGetSyncCapabilities).not.toHaveBeenCalled();
    expect(mockCreateSyncJob).not.toHaveBeenCalled();
    expect(screen.queryByText("Run registrate")).not.toBeInTheDocument();
    expect(screen.getByText("Nessun job registrato")).toBeInTheDocument();
    expect(fullButton()).not.toBeDisabled();
  });

  test("shows load errors with Error message or fallback", async () => {
    mockGetSyncCapabilities.mockRejectedValueOnce(new Error("load failed"));
    render(<SyncPage />);
    expect(await screen.findByText("load failed")).toHaveClass("text-sm", "text-red-600");
    expect(screen.getByText("Capabilities non disponibili")).toBeInTheDocument();

    mockGetSyncCapabilities.mockRejectedValueOnce("nope");
    fireEvent.click(screen.getByRole("button", { name: "Aggiorna" }));
    expect(await screen.findByText("Errore caricamento sync")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Aggiorna" }));
    await screen.findByText("Run registrate");
    await waitFor(() => expect(screen.queryByText("Errore caricamento sync")).not.toBeInTheDocument());
    expect(mockGetSyncJobs).toHaveBeenCalledTimes(3);
  });

  test("full scan disables both actions while pending and reports the queued job", async () => {
    await renderLoaded();
    const pending = deferred<SyncJob>();
    mockCreateSyncJob.mockReturnValueOnce(pending.promise);

    fireEvent.click(fullButton());
    expect(mockCreateSyncJob).toHaveBeenCalledWith("token", "full");
    expect(fullButton()).toHaveTextContent("Full scan...");
    expect(fullButton()).toBeDisabled();
    expect(quickButton()).toBeDisabled();
    expect(quickButton()).toHaveTextContent("Sync rapida");

    await act(async () => {
      pending.resolve(job({ id: 9 }));
    });
    expect(await screen.findByText("Job #9 accodato per full scan del NAS.")).toBeInTheDocument();
    expect(mockGetSyncJobs).toHaveBeenCalledTimes(2);
    expect(fullButton()).toHaveTextContent("Full scan");
    expect(fullButton()).not.toBeDisabled();
    expect(quickButton()).not.toBeDisabled();

    expect(screen.getByText("Ultimo aggiornamento")).toBeInTheDocument();
    expect(metricBySub("full · succeeded")).toBe("#7");
    expect(metricBySub("Disponibile a completamento job")).toBe("42");
    expect(metricBySub("Persistiti nell'ultimo job")).toBe("11");
    expect(metricBySub("Persistite nell'ultimo job")).toBe("5");
  });

  test("quick sync shows loading state, null snapshot fallback and clears errors", async () => {
    mockGetSyncJobs.mockResolvedValue([job({ id: 3, snapshot_id: null })]);
    await renderLoaded();
    const pending = deferred<SyncJob>();
    mockCreateSyncJob.mockReturnValueOnce(pending.promise);

    fireEvent.click(quickButton());
    expect(mockCreateSyncJob).toHaveBeenCalledWith("token", "quick");
    expect(quickButton()).toHaveTextContent("Sincronizzazione...");
    expect(quickButton()).toBeDisabled();
    expect(fullButton()).toBeDisabled();
    expect(fullButton()).toHaveTextContent("Full scan");

    await act(async () => {
      pending.resolve(job({ id: 10 }));
    });
    expect(await screen.findByText("Job #10 accodato per sincronizzazione rapida.")).toBeInTheDocument();
    expect(metricBySub("Disponibile a completamento job")).toBe("—");
    expect(quickButton()).toHaveTextContent("Sync rapida");
  });

  test("status message without jobs hides latest job metrics; sync errors clear the message", async () => {
    mockGetSyncJobs.mockResolvedValue([]);
    await renderLoaded();
    mockCreateSyncJob.mockResolvedValueOnce(job({ id: 11 }));

    fireEvent.click(quickButton());
    expect(await screen.findByText("Job #11 accodato per sincronizzazione rapida.")).toBeInTheDocument();
    expect(screen.getByText("Ultimo aggiornamento")).toBeInTheDocument();
    expect(screen.queryByText("Disponibile a completamento job")).not.toBeInTheDocument();

    mockCreateSyncJob.mockRejectedValueOnce(new Error("sync failed"));
    fireEvent.click(fullButton());
    expect(await screen.findByText("sync failed")).toBeInTheDocument();
    expect(screen.queryByText("Ultimo aggiornamento")).not.toBeInTheDocument();
    expect(fullButton()).not.toBeDisabled();

    mockCreateSyncJob.mockRejectedValueOnce(42);
    fireEvent.click(quickButton());
    expect(await screen.findByText("Errore sync NAS")).toBeInTheDocument();
    expect(quickButton()).not.toBeDisabled();
  });

  test("retry and cancel actions call the API, reload and report outcomes", async () => {
    mockGetSyncJobs.mockResolvedValue([job({ id: 8, status: "running" }), job({ id: 6, status: "failed" })]);
    await renderLoaded();

    const [jobsTable] = tables();
    const [runningRow, failedRow] = bodyRows(jobsTable);
    expect(cellTexts(runningRow)[2]).toBe("In corso");
    expect(within(runningRow).getByText("In corso")).toHaveClass("animate-pulse");
    expect(within(runningRow).queryByRole("button", { name: "Riprova" })).not.toBeInTheDocument();
    expect(within(failedRow).queryByRole("button", { name: "Annulla" })).not.toBeInTheDocument();

    mockCancelSyncJob.mockResolvedValueOnce(undefined);
    fireEvent.click(within(runningRow).getByRole("button", { name: "Annulla" }));
    expect(await screen.findByText("Job #8 annullato.")).toBeInTheDocument();
    expect(mockCancelSyncJob).toHaveBeenCalledWith("token", 8);
    await waitFor(() => expect(mockGetSyncJobs).toHaveBeenCalledTimes(2));

    mockRetrySyncJob.mockResolvedValueOnce(undefined);
    fireEvent.click(within(bodyRows(tables()[0])[1]).getByRole("button", { name: "Riprova" }));
    expect(await screen.findByText("Job #6 rimesso in coda.")).toBeInTheDocument();
    expect(mockRetrySyncJob).toHaveBeenCalledWith("token", 6);
    await waitFor(() => expect(mockGetSyncJobs).toHaveBeenCalledTimes(3));

    mockRetrySyncJob.mockRejectedValueOnce(new Error("retry failed"));
    fireEvent.click(within(bodyRows(tables()[0])[1]).getByRole("button", { name: "Riprova" }));
    expect(await screen.findByText("retry failed")).toBeInTheDocument();
    expect(screen.getByText("Job #6 rimesso in coda.")).toBeInTheDocument();

    mockRetrySyncJob.mockRejectedValueOnce("x");
    fireEvent.click(within(bodyRows(tables()[0])[1]).getByRole("button", { name: "Riprova" }));
    expect(await screen.findByText("Errore riavvio job NAS")).toBeInTheDocument();

    mockCancelSyncJob.mockRejectedValueOnce(new Error("cancel failed"));
    fireEvent.click(within(bodyRows(tables()[0])[0]).getByRole("button", { name: "Annulla" }));
    expect(await screen.findByText("cancel failed")).toBeInTheDocument();

    mockCancelSyncJob.mockRejectedValueOnce(null);
    fireEvent.click(within(bodyRows(tables()[0])[0]).getByRole("button", { name: "Annulla" }));
    expect(await screen.findByText("Errore annullamento job NAS")).toBeInTheDocument();
    expect(mockGetSyncJobs).toHaveBeenCalledTimes(3);
  });

  test("retry and cancel do nothing once the token is gone", async () => {
    mockGetSyncJobs.mockResolvedValue([job({ id: 8, status: "running" }), job({ id: 6, status: "failed" })]);
    await renderLoaded();
    mockGetStoredAccessToken.mockReturnValue(null);

    fireEvent.click(screen.getByRole("button", { name: "Annulla" }));
    fireEvent.click(screen.getByRole("button", { name: "Riprova" }));
    await act(async () => {});

    expect(mockCancelSyncJob).not.toHaveBeenCalled();
    expect(mockRetrySyncJob).not.toHaveBeenCalled();
    expect(mockGetSyncJobs).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Ultimo aggiornamento")).not.toBeInTheDocument();
  });

  test("polls every 5s only while a job is pending or running and clears the interval", async () => {
    const setIntervalSpy = vi.spyOn(window, "setInterval");
    const clearIntervalSpy = vi.spyOn(window, "clearInterval");
    mockGetSyncJobs.mockResolvedValue([job({ id: 2, status: "pending" })]);
    const view = await renderLoaded();

    const pollCall = setIntervalSpy.mock.calls.find((call) => call[1] === 5000);
    expect(pollCall).toBeDefined();
    expect(within(bodyRows(tables()[0])[0]).getByText("In coda")).toBeInTheDocument();
    expect(within(bodyRows(tables()[0])[0]).getByRole("button", { name: "Annulla" })).toBeInTheDocument();

    mockGetSyncJobs.mockResolvedValue([job({ id: 2, status: "succeeded" })]);
    await act(async () => {
      (pollCall![0] as () => void)();
    });
    await waitFor(() => expect(mockGetSyncJobs).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(within(bodyRows(tables()[0])[0]).getByText("Completato")).toBeInTheDocument());
    expect(clearIntervalSpy).toHaveBeenCalled();
    const pollCount = setIntervalSpy.mock.calls.filter((call) => call[1] === 5000).length;
    view.unmount();
    expect(setIntervalSpy.mock.calls.filter((call) => call[1] === 5000)).toHaveLength(pollCount);
  });
});
