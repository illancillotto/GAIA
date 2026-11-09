import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { PresenzeSyncWorkspace } from "@/components/presenze/presenze-sync-workspace";
import type { PresenzeAutoSyncConfig, PresenzeCredential, PresenzeSyncJob, PresenzeSyncJobSummary } from "@/types/api";

const mocks = vi.hoisted(() => ({
  getStoredAccessToken: vi.fn(),
  cancelPresenzeSyncJob: vi.fn(),
  createPresenzeSyncJob: vi.fn(),
  deletePresenzeSyncJob: vi.fn(),
  downloadPresenzeSyncArtifact: vi.fn(),
  getPresenzeAutoSyncConfig: vi.fn(),
  listPresenzeCredentials: vi.fn(),
  listPresenzeSyncJobs: vi.fn(),
  retryPresenzeSyncJob: vi.fn(),
  retrySelectedPresenzeSyncJob: vi.fn(),
  updatePresenzeAutoSyncConfig: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getStoredAccessToken: mocks.getStoredAccessToken,
}));

vi.mock("@/lib/api", () => ({
  cancelPresenzeSyncJob: mocks.cancelPresenzeSyncJob,
  createPresenzeSyncJob: mocks.createPresenzeSyncJob,
  deletePresenzeSyncJob: mocks.deletePresenzeSyncJob,
  downloadPresenzeSyncArtifact: mocks.downloadPresenzeSyncArtifact,
  getPresenzeAutoSyncConfig: mocks.getPresenzeAutoSyncConfig,
  listPresenzeCredentials: mocks.listPresenzeCredentials,
  listPresenzeSyncJobs: mocks.listPresenzeSyncJobs,
  retryPresenzeSyncJob: mocks.retryPresenzeSyncJob,
  retrySelectedPresenzeSyncJob: mocks.retrySelectedPresenzeSyncJob,
  updatePresenzeAutoSyncConfig: mocks.updatePresenzeAutoSyncConfig,
}));

// Le guardie difensive raggiungibili solo con controlli disabilitati o con valori di evento che il DOM non
// produce vengono caratterizzate invocando gli handler registrati da React (internals `__reactProps$`,
// stessa tecnica di network-firewalls-page e campaign-utenze-import-page-r201).
function reactProps(element: HTMLElement) {
  const propsKey = Object.keys(element).find((key) => key.startsWith("__reactProps$"));
  return (element as unknown as Record<string, { onClick?: () => unknown; onChange?: (event: unknown) => unknown }>)[propsKey!];
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeCredential(overrides: Partial<PresenzeCredential> = {}): PresenzeCredential {
  return {
    id: 4,
    application_user_id: 1,
    label: "Ufficio HR",
    username: "hr.inaz",
    active: true,
    last_used_at: null,
    last_authenticated_url: null,
    last_error: null,
    consecutive_failures: 0,
    created_at: "2026-05-29T09:00:00Z",
    updated_at: "2026-05-29T09:00:00Z",
    ...overrides,
  };
}

function makeConfig(overrides: Partial<PresenzeAutoSyncConfig> = {}): PresenzeAutoSyncConfig {
  return {
    job_enabled: false,
    credential_id: null,
    collaborator_limit: null,
    updated_at: null,
    updated_by_user_id: null,
    schedule_cron: "0 6,12,18 * * *",
    schedule_timezone: "Europe/Rome",
    schedule_times: ["06:00", "12:00", "18:00"],
    ...overrides,
  };
}

function makeJob(overrides: Partial<PresenzeSyncJob> = {}): PresenzeSyncJob {
  return {
    id: "job-1",
    status: "completed",
    requested_by_user_id: 1,
    credential_id: 4,
    import_job_id: null,
    period_start: "2026-05-01",
    period_end: "2026-05-31",
    collaborator_limit: null,
    records_imported: 10,
    records_skipped: 1,
    records_errors: 0,
    json_artifact_path: "/tmp/sync/job-1.json",
    worker_log_path: "/tmp/sync/job-1.log",
    worker_pid: 4242,
    attempt_count: 1,
    max_attempts: 3,
    error_detail: null,
    params_json: null,
    created_at: "2026-05-29T09:00:00Z",
    started_at: null,
    finished_at: null,
    ...overrides,
  };
}

function makeSummary(overrides: Partial<PresenzeSyncJobSummary> = {}): PresenzeSyncJobSummary {
  return {
    sync_job_id: "job-1",
    import_job_id: null,
    status: "failed",
    records_imported: 0,
    records_skipped: 0,
    records_errors: 2,
    completed_collaborators: 0,
    failed_collaborators: 2,
    total_collaborators: 2,
    resumed_from_checkpoint: false,
    error_items: [],
    ...overrides,
  };
}

function summaryBlob(summary: unknown): Blob {
  return { text: async () => JSON.stringify(summary) } as unknown as Blob;
}

function jobCard(jobId: string): HTMLElement {
  const card = screen
    .getAllByText((_, element) => element?.tagName === "P" && (element.textContent ?? "").startsWith("JSON:"))
    .map((element) => element.closest(".rounded-2xl") as HTMLElement)
    .find((element) => element.textContent?.includes(`/tmp/sync/${jobId}.json`));
  if (!card) throw new Error(`card ${jobId} not found`);
  return card;
}

function pollingCallback(spy: { mock: { calls: unknown[][] } }): () => void {
  const call = spy.mock.calls.find((args) => args[1] === 10000);
  if (!call) throw new Error("polling interval not registered");
  return call[0] as () => void;
}

describe("PresenzeSyncWorkspace", () => {
  const originalCreateObjectURL = window.URL.createObjectURL;
  const originalRevokeObjectURL = window.URL.revokeObjectURL;

  beforeEach(() => {
    vi.resetAllMocks();
    mocks.getStoredAccessToken.mockReturnValue("token");
    mocks.listPresenzeSyncJobs.mockResolvedValue([]);
    mocks.listPresenzeCredentials.mockResolvedValue([makeCredential()]);
    mocks.getPresenzeAutoSyncConfig.mockResolvedValue(makeConfig());
    window.URL.createObjectURL = vi.fn(() => "blob:artifact");
    window.URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    window.URL.createObjectURL = originalCreateObjectURL;
    window.URL.revokeObjectURL = originalRevokeObjectURL;
    vi.restoreAllMocks();
  });

  test("without token renders the empty shell and every handler is a no-op", async () => {
    mocks.getStoredAccessToken.mockReturnValue(null);
    const { container } = render(<PresenzeSyncWorkspace />);

    expect(container.firstElementChild).toHaveClass("space-y-8");
    expect(screen.getByText("Nessun job attivo")).toBeInTheDocument();
    expect(screen.getByText("Puoi avviare una nuova sync live dal pannello sotto.")).toBeInTheDocument();
    expect(screen.getByText("Seleziona una credenziale attiva per avviare il worker.")).toBeInTheDocument();
    expect(screen.getByText("Nessun job disponibile")).toBeInTheDocument();
    expect(screen.getByText("Automatico disattivo")).toBeInTheDocument();
    expect(screen.getByText("06:00 · 12:00 · 18:00")).toBeInTheDocument();
    expect(screen.getByText("Timezone Europe/Rome")).toBeInTheDocument();
    expect(screen.getByText("Non impostata")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Avvia sync live" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Attiva sync automatica" }));
    const [autoSelect] = screen.getAllByRole("combobox");
    fireEvent.change(autoSelect, { target: { value: "" } });
    expect(autoSelect).toHaveValue("");
    await act(async () => {
      await reactProps(screen.getByRole("button", { name: "Avvia sync live" })).onClick!();
    });

    expect(mocks.listPresenzeSyncJobs).not.toHaveBeenCalled();
    expect(mocks.updatePresenzeAutoSyncConfig).not.toHaveBeenCalled();
    expect(mocks.createPresenzeSyncJob).not.toHaveBeenCalled();
  });

  test("embedded mode uses the compact spacing", () => {
    mocks.getStoredAccessToken.mockReturnValue(null);
    const { container } = render(<PresenzeSyncWorkspace embedded />);
    expect(container.firstElementChild).toHaveClass("space-y-6");
  });

  test("shows load errors with Error message and fallback", async () => {
    mocks.listPresenzeSyncJobs.mockRejectedValueOnce(new Error("lista non disponibile"));
    const first = render(<PresenzeSyncWorkspace />);
    expect(await screen.findByText("lista non disponibile")).toBeInTheDocument();
    first.unmount();

    mocks.getPresenzeAutoSyncConfig.mockRejectedValueOnce("boom");
    render(<PresenzeSyncWorkspace />);
    expect(await screen.findByText("Errore caricamento job sync giornaliere")).toBeInTheDocument();
  });

  test("resolves the selected credential on every polling refresh and clears the interval on unmount", async () => {
    const setIntervalSpy = vi.spyOn(window, "setInterval");
    const clearIntervalSpy = vi.spyOn(window, "clearInterval");
    mocks.listPresenzeCredentials.mockResolvedValue([
      makeCredential({ id: 4, label: "Vecchia", username: "old", active: false }),
      makeCredential({ id: 5, label: "HR", username: "hr", active: true }),
      makeCredential({ id: 6, label: "Admin", username: "admin", active: true }),
    ]);
    mocks.getPresenzeAutoSyncConfig.mockResolvedValue(makeConfig({ credential_id: 6 }));

    const view = render(<PresenzeSyncWorkspace />);

    expect(await screen.findAllByText("Admin · admin", { selector: "p" })).toHaveLength(2);
    expect(screen.getAllByText(/Vecchia · old\s+\(disattiva\)/)).toHaveLength(2);
    const portalSelect = screen.getAllByRole("combobox")[1];
    expect(portalSelect).toHaveValue("6");
    expect(mocks.listPresenzeSyncJobs).toHaveBeenCalledWith("token");

    fireEvent.change(portalSelect, { target: { value: "5" } });
    expect(screen.getByText("HR · hr", { selector: "p" })).toBeInTheDocument();

    const poll = pollingCallback(setIntervalSpy);
    await act(async () => {
      poll();
    });
    await waitFor(() => expect(mocks.listPresenzeSyncJobs).toHaveBeenCalledTimes(2));
    expect(portalSelect).toHaveValue("5");

    mocks.listPresenzeCredentials.mockResolvedValue([
      makeCredential({ id: 5, label: "HR", username: "hr", active: false }),
      makeCredential({ id: 6, label: "Admin", username: "admin", active: false }),
      makeCredential({ id: 7, label: "Nuova", username: "nuova", active: true }),
    ]);
    await act(async () => {
      poll();
    });
    await waitFor(() => expect(portalSelect).toHaveValue("7"));
    expect(screen.getByText("Nuova · nuova", { selector: "p" })).toBeInTheDocument();

    mocks.listPresenzeCredentials.mockResolvedValue([makeCredential({ id: 7, label: "Nuova", username: "nuova", active: false })]);
    await act(async () => {
      poll();
    });
    await waitFor(() => expect(screen.getByText("Seleziona una credenziale attiva per avviare il worker.")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Avvia sync live" })).toBeDisabled();

    const intervalId = setIntervalSpy.mock.results[setIntervalSpy.mock.calls.findIndex((args) => args[1] === 10000)].value;
    view.unmount();
    expect(clearIntervalSpy).toHaveBeenCalledWith(intervalId);
  });

  test("falls back to a generic label when the selected credential is not in the list", async () => {
    render(<PresenzeSyncWorkspace />);
    expect(await screen.findAllByText("Ufficio HR · hr.inaz", { selector: "p" })).toHaveLength(1);
    const portalSelect = screen.getAllByRole("combobox")[1];

    act(() => {
      reactProps(portalSelect).onChange!({ target: { value: "999" } });
    });

    expect(screen.getByText("Credenziale pronta")).toBeInTheDocument();
  });

  test("toggles the automatic sync with busy state, messages and errors", async () => {
    mocks.getPresenzeAutoSyncConfig.mockResolvedValue(
      makeConfig({ collaborator_limit: 25, updated_at: "2026-05-29T09:00:00Z", schedule_times: ["07:00"], schedule_timezone: "UTC" }),
    );
    render(<PresenzeSyncWorkspace />);
    expect(await screen.findByText("07:00")).toBeInTheDocument();
    expect(screen.getByText("Timezone UTC")).toBeInTheDocument();
    expect(screen.queryByText("n/d")).not.toBeInTheDocument();

    const pending = deferred<PresenzeAutoSyncConfig>();
    mocks.updatePresenzeAutoSyncConfig.mockReturnValueOnce(pending.promise);
    const toggle = screen.getByRole("button", { name: "Attiva sync automatica" });
    expect(toggle).toHaveClass("btn-primary");
    fireEvent.click(toggle);

    expect(mocks.updatePresenzeAutoSyncConfig).toHaveBeenCalledWith("token", {
      job_enabled: true,
      credential_id: 4,
      collaborator_limit: 25,
    });
    expect(await screen.findByRole("button", { name: "Salvataggio..." })).toBeDisabled();
    expect(screen.getAllByRole("combobox")[0]).toBeDisabled();
    await act(async () => {
      pending.resolve(makeConfig({ job_enabled: true, credential_id: 4, collaborator_limit: 25, updated_at: "invalid-date" }));
    });

    expect(await screen.findByText("Sync automatica attivata.")).toBeInTheDocument();
    expect(screen.getByText("Automatico attivo")).toBeInTheDocument();
    expect(screen.getByText("invalid-date")).toBeInTheDocument();
    expect(screen.getAllByText("Ufficio HR · hr.inaz", { selector: "p" })).toHaveLength(2);
    const disable = screen.getByRole("button", { name: "Disattiva sync automatica" });
    expect(disable).toHaveClass("btn-secondary");

    mocks.updatePresenzeAutoSyncConfig.mockResolvedValueOnce(makeConfig({ job_enabled: false, credential_id: 4 }));
    fireEvent.click(disable);
    expect(await screen.findByText("Sync automatica disattivata.")).toBeInTheDocument();
    expect(mocks.updatePresenzeAutoSyncConfig).toHaveBeenLastCalledWith("token", {
      job_enabled: false,
      credential_id: 4,
      collaborator_limit: 25,
    });

    mocks.updatePresenzeAutoSyncConfig.mockRejectedValueOnce(new Error("salvataggio fallito"));
    fireEvent.click(screen.getByRole("button", { name: "Attiva sync automatica" }));
    expect(await screen.findByText("salvataggio fallito")).toBeInTheDocument();
    expect(screen.queryByText("Sync automatica disattivata.")).not.toBeInTheDocument();

    mocks.updatePresenzeAutoSyncConfig.mockRejectedValueOnce("x");
    fireEvent.click(screen.getByRole("button", { name: "Attiva sync automatica" }));
    expect(await screen.findByText("Errore aggiornamento sync automatica")).toBeInTheDocument();
  });

  test("blocks enabling without credential and disables with a null credential", async () => {
    mocks.listPresenzeCredentials.mockResolvedValue([makeCredential({ active: false })]);
    mocks.getPresenzeAutoSyncConfig.mockResolvedValue(makeConfig());
    const view = render(<PresenzeSyncWorkspace />);
    await waitFor(() => expect(mocks.getPresenzeAutoSyncConfig).toHaveBeenCalled());
    await screen.findAllByText(/\(disattiva\)/);

    fireEvent.click(screen.getByRole("button", { name: "Attiva sync automatica" }));
    expect(await screen.findByText("Seleziona una credenziale attiva prima di attivare la sync automatica.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Attiva sync automatica" })).not.toBeDisabled();
    expect(mocks.updatePresenzeAutoSyncConfig).not.toHaveBeenCalled();
    view.unmount();

    mocks.getPresenzeAutoSyncConfig.mockResolvedValue(makeConfig({ job_enabled: true }));
    mocks.updatePresenzeAutoSyncConfig.mockResolvedValueOnce(makeConfig());
    render(<PresenzeSyncWorkspace />);
    fireEvent.click(await screen.findByRole("button", { name: "Disattiva sync automatica" }));
    expect(await screen.findByText("Sync automatica disattivata.")).toBeInTheDocument();
    expect(mocks.updatePresenzeAutoSyncConfig).toHaveBeenCalledWith("token", {
      job_enabled: false,
      credential_id: null,
      collaborator_limit: null,
    });
  });

  test("changes the automatic credential locally", async () => {
    render(<PresenzeSyncWorkspace />);
    await screen.findByText("Ufficio HR · hr.inaz", { selector: "p" });
    const autoSelect = screen.getAllByRole("combobox")[0];

    fireEvent.change(autoSelect, { target: { value: "4" } });
    expect(autoSelect).toHaveValue("4");
    expect(screen.getAllByText("Ufficio HR · hr.inaz", { selector: "p" })).toHaveLength(2);

    fireEvent.change(autoSelect, { target: { value: "" } });
    expect(autoSelect).toHaveValue("");
    expect(screen.getByText("Non impostata")).toBeInTheDocument();
    expect(mocks.updatePresenzeAutoSyncConfig).not.toHaveBeenCalled();
  });

  test("creates a live sync job with busy state, refresh and errors", async () => {
    render(<PresenzeSyncWorkspace />);
    await screen.findByText("Ufficio HR · hr.inaz", { selector: "p" });
    const [yearInput, monthInput, limitInput] = screen.getAllByRole("textbox");
    fireEvent.change(yearInput, { target: { value: "2025" } });
    fireEvent.change(monthInput, { target: { value: "03" } });
    fireEvent.change(limitInput, { target: { value: "10" } });
    expect(limitInput).toHaveAttribute("placeholder", "Vuoto = tutti");

    const pending = deferred<PresenzeSyncJob>();
    mocks.createPresenzeSyncJob.mockReturnValueOnce(pending.promise);
    fireEvent.click(screen.getByRole("button", { name: "Avvia sync live" }));
    expect(mocks.createPresenzeSyncJob).toHaveBeenCalledWith("token", {
      year: 2025,
      month: 3,
      credential_id: 4,
      collaborator_limit: 10,
    });
    expect(await screen.findByRole("button", { name: "Avvio..." })).toBeDisabled();
    await act(async () => {
      pending.resolve(makeJob({ period_start: "2025-03-01" }));
    });
    expect(await screen.findByText("Job live sync creato per 2025-03.")).toBeInTheDocument();
    expect(mocks.listPresenzeSyncJobs).toHaveBeenCalledTimes(2);

    fireEvent.change(limitInput, { target: { value: "" } });
    mocks.createPresenzeSyncJob.mockRejectedValueOnce(new Error("worker occupato"));
    fireEvent.click(screen.getByRole("button", { name: "Avvia sync live" }));
    expect(await screen.findByText("worker occupato")).toBeInTheDocument();
    expect(mocks.createPresenzeSyncJob).toHaveBeenLastCalledWith("token", {
      year: 2025,
      month: 3,
      credential_id: 4,
      collaborator_limit: null,
    });

    mocks.createPresenzeSyncJob.mockRejectedValueOnce(null);
    fireEvent.click(screen.getByRole("button", { name: "Avvia sync live" }));
    expect(await screen.findByText("Errore avvio sync giornaliere")).toBeInTheDocument();
  });

  test("guards job creation without a selected credential", async () => {
    mocks.listPresenzeCredentials.mockResolvedValue([]);
    render(<PresenzeSyncWorkspace />);
    await waitFor(() => expect(mocks.listPresenzeCredentials).toHaveBeenCalled());
    const button = screen.getByRole("button", { name: "Avvia sync live" });
    expect(button).toBeDisabled();

    await act(async () => {
      await reactProps(button).onClick!();
    });

    expect(screen.getByText("Seleziona una credenziale attiva prima di avviare la sync.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Avvia sync live" })).toBeDisabled();
    expect(mocks.createPresenzeSyncJob).not.toHaveBeenCalled();
  });

  test("a blank last event keeps the progress summary hidden", async () => {
    mocks.listPresenzeSyncJobs.mockResolvedValue([
      makeJob({ id: "job-blank", params_json: { progress: { last_event: "" } } }),
    ]);

    render(<PresenzeSyncWorkspace />);

    expect(await screen.findByText("Dettagli avanzamento")).toBeInTheDocument();
    expect(screen.queryByText(/^Evento /)).not.toBeInTheDocument();
    expect(screen.queryByText(/^Avanzamento \d/)).not.toBeInTheDocument();
  });

  test("renders job cards for every progress shape", async () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    mocks.listPresenzeSyncJobs.mockResolvedValue([
      makeJob({
        id: "job-run",
        status: "running",
        json_artifact_path: "/tmp/sync/job-run.json",
        params_json: {
          progress: {
            index: 2,
            total: 5,
            employee_code: "1854",
            name: "AMADU",
            completed_collaborators: 1,
            failed_collaborators: 0,
            last_event: "collaborator_done",
            last_event_at: "2026-05-29T09:05:00Z",
            elapsed_seconds: 30.5,
            daily_rows: 31,
            summary_rows: 1,
            resumed: true,
            state: "running",
            error: "timeout portale",
          },
        },
      }),
      makeJob({
        id: "job-legacy",
        status: "failed",
        credential_id: null,
        attempt_count: 3,
        max_attempts: 3,
        json_artifact_path: null,
        worker_log_path: null,
        error_detail: "boom",
      }),
      makeJob({
        id: "job-retry",
        status: "failed",
        json_artifact_path: "/tmp/sync/job-retry.json",
        worker_pid: null,
        created_at: "not-a-date",
        params_json: {
          progress: {
            total_collaborators: 10,
            error_count: 2,
            elapsed_seconds: 125,
            resumed: false,
            last_event: { phase: "login" },
            state: { type: "worker" },
            error: 42,
            current_collaborator: { employee_code: "77", name: "ROSSI" },
          } as never,
        },
      }),
      makeJob({
        id: "job-resume",
        status: "failed",
        attempt_count: 3,
        max_attempts: 3,
        json_artifact_path: "/tmp/sync/job-resume.json",
        error_detail: "dettaglio job",
        params_json: { checkpoint: { completed_employee_codes: ["1"] }, progress: {} },
      }),
      makeJob({
        id: "job-empty-checkpoint",
        status: "failed",
        attempt_count: 3,
        max_attempts: 3,
        json_artifact_path: "/tmp/sync/job-empty-checkpoint.json",
        params_json: {
          checkpoint: { completed_employee_codes: [] },
          progress: { state: 7, index: 3, last_event: true } as never,
        },
      }),
      makeJob({
        id: "job-pending",
        status: "pending",
        json_artifact_path: "/tmp/sync/job-pending.json",
        params_json: { checkpoint: "invalid", progress: { state: { name: "solo", employee_code: 1 } } as never },
      }),
      makeJob({
        id: "job-cancelled",
        status: "cancelled",
        json_artifact_path: "/tmp/sync/job-cancelled.json",
        params_json: { progress: { state: circular } as never },
      }),
      makeJob({
        id: "job-completed",
        status: "completed",
        json_artifact_path: "/tmp/sync/job-completed.json",
        params_json: { progress: { state: (() => "fn") as never, name: "SOLO NOME", employee_code: { name: "Mario", employee_code: "9" } } as never },
      }),
      makeJob({
        id: "job-other",
        status: "queued",
        json_artifact_path: "/tmp/sync/job-other.json",
        params_json: { progress: { state: null } as never },
      }),
    ]);

    render(<PresenzeSyncWorkspace />);

    expect(await screen.findByText("Job attivo: running")).toBeInTheDocument();
    expect(screen.getByText("job-run · periodo 2026-05-01 / 2026-05-31")).toBeInTheDocument();
    expect(screen.getAllByText("maggio 2026")).toHaveLength(9);

    const run = jobCard("job-run");
    expect(within(run).getByText(/^running · credenziale #4 · tentativo 1\/3 · importati 10 · scartati 1 · errori 0$/)).toBeInTheDocument();
    expect(within(run).getByText("Avanzamento 2/5")).toBeInTheDocument();
    expect(within(run).getByText("Collaboratore corrente: 1854 · AMADU")).toBeInTheDocument();
    expect(within(run).getByText(/^Completati 1 · Falliti 0 · Ultimo update \d{2}\/\d{2}\/\d{2}, \d{2}:\d{2}:\d{2}$/)).toBeInTheDocument();
    expect(within(run).getByText("JSON: /tmp/sync/job-run.json · Log: /tmp/sync/job-1.log")).toBeInTheDocument();
    expect(within(run).getByRole("button", { name: "Annulla job" })).toBeInTheDocument();
    expect(within(run).queryByRole("button", { name: "Elimina" })).not.toBeInTheDocument();
    expect(within(run).getByText("Dettagli avanzamento")).toBeInTheDocument();
    expect(within(run).getByText("running")).toBeInTheDocument();
    expect(within(run).getByText("PID 4242")).toBeInTheDocument();
    expect(within(run).getByText("2/5")).toBeInTheDocument();
    expect(within(run).getByText("completati 1 · falliti 0")).toBeInTheDocument();
    expect(within(run).getByText("1854 · AMADU")).toBeInTheDocument();
    expect(within(run).getByText("righe giorno 31 · summary 1")).toBeInTheDocument();
    expect(within(run).getByText("30.5s")).toBeInTheDocument();
    expect(within(run).getByText(/^collaborator_done · \d{2}\/\d{2}\/\d{2}/)).toBeInTheDocument();
    expect(within(run).getByText("Resume da checkpoint: si")).toBeInTheDocument();
    expect(within(run).getByText("timeout portale")).toBeInTheDocument();
    expect(within(run).getByText("Avviato: n/d")).toBeInTheDocument();
    expect(within(run).queryByText("Collaboratori falliti")).not.toBeInTheDocument();

    const legacy = screen.getByText("JSON: n/d · Log: n/d").closest(".rounded-2xl") as HTMLElement;
    expect(within(legacy).getByText(/^failed · configurazione legacy · tentativo 3\/3/)).toBeInTheDocument();
    expect(within(legacy).getByText("boom")).toBeInTheDocument();
    expect(within(legacy).queryByRole("button", { name: /Riprova|Riprendi/ })).not.toBeInTheDocument();
    expect(within(legacy).getByRole("button", { name: "Elimina" })).toBeInTheDocument();
    expect(within(legacy).queryByText("Dettagli avanzamento")).not.toBeInTheDocument();
    expect(within(legacy).queryByText(/^Avanzamento|^Evento/)).not.toBeInTheDocument();

    const retry = jobCard("job-retry");
    expect(within(retry).getByText("Evento login")).toBeInTheDocument();
    expect(within(retry).getByText("Collaboratore corrente: 77 · ROSSI")).toBeInTheDocument();
    expect(within(retry).getByRole("button", { name: "Riprova" })).toBeInTheDocument();
    expect(within(retry).getByText("worker")).toBeInTheDocument();
    expect(within(retry).getByText("PID n/d")).toBeInTheDocument();
    expect(within(retry).getByText("completati 0 · falliti 2")).toBeInTheDocument();
    expect(within(retry).getByText("righe giorno n/d · summary n/d")).toBeInTheDocument();
    expect(within(retry).getByText("2m 5s")).toBeInTheDocument();
    expect(within(retry).getByText("login · n/d")).toBeInTheDocument();
    expect(within(retry).getByText("Creato: not-a-date")).toBeInTheDocument();
    expect(within(retry).getByText("Resume da checkpoint: no")).toBeInTheDocument();
    expect(within(retry).getByText("42")).toBeInTheDocument();
    expect(within(retry).getByText("Collaboratori falliti")).toBeInTheDocument();
    expect(within(retry).getByText("Carica il summary del job per vedere e rilanciare i singoli casi.")).toBeInTheDocument();

    const resume = jobCard("job-resume");
    expect(within(resume).getByRole("button", { name: "Riprendi" })).toBeInTheDocument();
    expect(within(resume).getByText("Evento n/d")).toBeInTheDocument();
    expect(within(resume).queryByText(/Collaboratore corrente/)).not.toBeInTheDocument();
    expect(within(resume).getAllByText("n/d").length).toBeGreaterThanOrEqual(3);
    expect(within(resume).getByText("n/d · n/d")).toBeInTheDocument();
    // normalizeSyncJob rende sempre stringhe `state` ed `error`: "Stato worker" e "Ultimo errore"
    // non ricadono mai su job.status, job.error_detail o sul testo "Nessun errore registrato".
    const stateBox = within(resume).getByText("Stato worker").parentElement as HTMLElement;
    expect(stateBox.querySelector("p.mt-1")).toHaveTextContent(/^n\/d$/);
    const errorBox = within(resume).getByText("Ultimo errore").parentElement as HTMLElement;
    expect(errorBox.querySelector("p.mt-1")).toHaveTextContent(/^$/);
    expect(within(resume).getAllByText("dettaglio job")).toHaveLength(1);
    expect(screen.queryByText("Nessun errore registrato")).not.toBeInTheDocument();

    const emptyCheckpoint = jobCard("job-empty-checkpoint");
    expect(within(emptyCheckpoint).queryByRole("button", { name: /Riprova|Riprendi/ })).not.toBeInTheDocument();
    expect(within(emptyCheckpoint).getByText("Evento true")).toBeInTheDocument();
    expect(within(emptyCheckpoint).getByText("7")).toBeInTheDocument();

    const pendingCard = jobCard("job-pending");
    expect(within(pendingCard).getByRole("button", { name: "Annulla job" })).toBeInTheDocument();
    expect(within(pendingCard).getByText('{"name":"solo","employee_code":1}')).toBeInTheDocument();

    const cancelled = jobCard("job-cancelled");
    expect(within(cancelled).getByRole("button", { name: "Elimina" })).toBeInTheDocument();
    expect(within(cancelled).queryByRole("button", { name: "Annulla job" })).not.toBeInTheDocument();

    const completed = jobCard("job-completed");
    expect(within(completed).getByRole("button", { name: "Elimina" })).toBeInTheDocument();
    expect(within(completed).getByText("Collaboratore corrente: 9 · Mario · SOLO NOME")).toBeInTheDocument();

    const other = jobCard("job-other");
    expect(within(other).queryByRole("button", { name: /Annulla job|Elimina|Riprova|Riprendi/ })).not.toBeInTheDocument();
    expect(within(other).getAllByRole("button")).toHaveLength(5);
  });

  test.each([
    ["json", "Scarica JSON", "JSON...", "presenze-sync-job-1-json.json"],
    ["log", "Scarica log", "Log...", "presenze-sync-job-1-log.log"],
    ["summary", "Scarica summary", "Summary...", "presenze-sync-job-1-summary.json"],
    ["progress", "Scarica progress", "Progress...", "presenze-sync-job-1-progress.json"],
    ["events", "Scarica eventi", "Eventi...", "presenze-sync-job-1-events.ndjson"],
  ])("downloads the %s artifact with busy label and file name", async (artifactName, idleLabel, busyLabel, fileName) => {
    mocks.listPresenzeSyncJobs.mockResolvedValue([makeJob()]);
    const blob = new Blob(["{}"]);
    const pending = deferred<Blob>();
    mocks.downloadPresenzeSyncArtifact.mockReturnValueOnce(pending.promise);
    const events: string[] = [];
    vi.mocked(window.URL.createObjectURL).mockImplementation((value) => {
      events.push(`create:${value === blob}`);
      return "blob:artifact";
    });
    vi.mocked(window.URL.revokeObjectURL).mockImplementation((value) => {
      events.push(`revoke:${value}`);
    });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      events.push(`click:${this.download}:${this.href}:${this.isConnected}`);
    });

    render(<PresenzeSyncWorkspace />);
    const button = await screen.findByRole("button", { name: idleLabel });
    const labels = ["Scarica JSON", "Scarica log", "Scarica summary", "Scarica progress", "Scarica eventi", "Elimina"];
    expect(within(jobCard("job-1")).getAllByRole("button").map((element) => element.textContent)).toEqual(labels);
    for (const element of within(jobCard("job-1")).getAllByRole("button")) {
      expect(element).toHaveClass("btn-secondary");
      expect(element).toHaveAttribute("type", "button");
    }

    fireEvent.click(button);
    expect(mocks.downloadPresenzeSyncArtifact).toHaveBeenCalledWith("token", "job-1", artifactName);
    const busy = await screen.findByRole("button", { name: busyLabel });
    expect(busy).toBeDisabled();
    expect(within(jobCard("job-1")).getAllByRole("button").filter((element) => (element as HTMLButtonElement).disabled)).toEqual([busy]);

    await act(async () => {
      pending.resolve(blob);
    });

    expect(await screen.findByRole("button", { name: idleLabel })).not.toBeDisabled();
    expect(events).toEqual(["create:true", `click:${fileName}:blob:artifact:true`, "revoke:blob:artifact"]);
    expect(document.querySelector("a[download]")).toBeNull();
  });

  test("download keeps the previous success message and reports errors", async () => {
    mocks.listPresenzeSyncJobs.mockResolvedValue([makeJob()]);
    mocks.updatePresenzeAutoSyncConfig.mockResolvedValueOnce(makeConfig({ job_enabled: true, credential_id: 4 }));
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    render(<PresenzeSyncWorkspace />);
    fireEvent.click(await screen.findByRole("button", { name: "Attiva sync automatica" }));
    expect(await screen.findByText("Sync automatica attivata.")).toBeInTheDocument();

    mocks.downloadPresenzeSyncArtifact.mockResolvedValueOnce(new Blob(["x"]));
    fireEvent.click(screen.getByRole("button", { name: "Scarica log" }));
    await waitFor(() => expect(window.URL.revokeObjectURL).toHaveBeenCalled());
    expect(screen.getByText("Sync automatica attivata.")).toBeInTheDocument();

    mocks.downloadPresenzeSyncArtifact.mockRejectedValueOnce(new Error("artefatto mancante"));
    fireEvent.click(screen.getByRole("button", { name: "Scarica JSON" }));
    expect(await screen.findByText("artefatto mancante")).toBeInTheDocument();
    expect(screen.getByText("Sync automatica attivata.")).toBeInTheDocument();

    mocks.downloadPresenzeSyncArtifact.mockRejectedValueOnce({});
    fireEvent.click(screen.getByRole("button", { name: "Scarica eventi" }));
    expect(await screen.findByText("Errore download artefatto sync giornaliere")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Scarica eventi" })).not.toBeDisabled();
  });

  test("cancels, retries and deletes jobs with busy labels, messages and errors", async () => {
    mocks.listPresenzeSyncJobs.mockResolvedValue([
      makeJob({ id: "job-run", status: "running", json_artifact_path: "/tmp/sync/job-run.json" }),
      makeJob({ id: "job-fail", status: "failed", json_artifact_path: "/tmp/sync/job-fail.json" }),
    ]);
    render(<PresenzeSyncWorkspace />);
    await screen.findByRole("button", { name: "Annulla job" });

    const cancelPending = deferred<PresenzeSyncJob>();
    mocks.cancelPresenzeSyncJob.mockReturnValueOnce(cancelPending.promise);
    fireEvent.click(screen.getByRole("button", { name: "Annulla job" }));
    expect(mocks.cancelPresenzeSyncJob).toHaveBeenCalledWith("token", "job-run");
    expect(await screen.findByRole("button", { name: "Stop..." })).toBeDisabled();
    await act(async () => {
      cancelPending.resolve(makeJob());
    });
    expect(await screen.findByText("Job job-run annullato.")).toBeInTheDocument();

    const retryPending = deferred<PresenzeSyncJob>();
    mocks.retryPresenzeSyncJob.mockReturnValueOnce(retryPending.promise);
    fireEvent.click(screen.getByRole("button", { name: "Riprova" }));
    expect(mocks.retryPresenzeSyncJob).toHaveBeenCalledWith("token", "job-fail");
    expect(await screen.findByRole("button", { name: "Riprendo..." })).toBeDisabled();
    expect(screen.queryByText("Job job-run annullato.")).not.toBeInTheDocument();
    await act(async () => {
      retryPending.resolve(makeJob());
    });
    expect(await screen.findByText("Retry avviato per job job-fail.")).toBeInTheDocument();

    const deletePending = deferred<void>();
    mocks.deletePresenzeSyncJob.mockReturnValueOnce(deletePending.promise);
    fireEvent.click(screen.getByRole("button", { name: "Elimina" }));
    expect(mocks.deletePresenzeSyncJob).toHaveBeenCalledWith("token", "job-fail");
    expect(await screen.findByRole("button", { name: "Elimino..." })).toBeDisabled();
    await act(async () => {
      deletePending.resolve();
    });
    expect(await screen.findByText("Job job-fail eliminato.")).toBeInTheDocument();
    expect(mocks.listPresenzeSyncJobs).toHaveBeenCalledTimes(4);

    mocks.cancelPresenzeSyncJob.mockRejectedValueOnce(new Error("stop negato"));
    fireEvent.click(screen.getByRole("button", { name: "Annulla job" }));
    expect(await screen.findByText("stop negato")).toBeInTheDocument();
    mocks.cancelPresenzeSyncJob.mockRejectedValueOnce(1);
    fireEvent.click(screen.getByRole("button", { name: "Annulla job" }));
    expect(await screen.findByText("Errore annullamento sync giornaliere")).toBeInTheDocument();

    mocks.retryPresenzeSyncJob.mockRejectedValueOnce(new Error("retry negato"));
    fireEvent.click(screen.getByRole("button", { name: "Riprova" }));
    expect(await screen.findByText("retry negato")).toBeInTheDocument();
    mocks.retryPresenzeSyncJob.mockRejectedValueOnce(1);
    fireEvent.click(screen.getByRole("button", { name: "Riprova" }));
    expect(await screen.findByText("Errore retry sync giornaliere")).toBeInTheDocument();

    mocks.deletePresenzeSyncJob.mockRejectedValueOnce(new Error("delete negato"));
    fireEvent.click(screen.getByRole("button", { name: "Elimina" }));
    expect(await screen.findByText("delete negato")).toBeInTheDocument();
    mocks.deletePresenzeSyncJob.mockRejectedValueOnce(1);
    fireEvent.click(screen.getByRole("button", { name: "Elimina" }));
    expect(await screen.findByText("Errore eliminazione job sync giornaliere")).toBeInTheDocument();
  });

  test("loads the failed summary and retries all or single collaborators", async () => {
    mocks.listPresenzeSyncJobs.mockResolvedValue([
      makeJob({ id: "job-fail", status: "failed", params_json: { progress: { failed_collaborators: 2 } } }),
    ]);
    render(<PresenzeSyncWorkspace />);

    const summaryPending = deferred<Blob>();
    mocks.downloadPresenzeSyncArtifact.mockReturnValueOnce(summaryPending.promise);
    fireEvent.click(await screen.findByRole("button", { name: "Carica falliti" }));
    expect(mocks.downloadPresenzeSyncArtifact).toHaveBeenCalledWith("token", "job-fail", "summary");
    expect(await screen.findByRole("button", { name: "Carico..." })).toBeDisabled();
    await act(async () => {
      summaryPending.resolve(
        summaryBlob(
          makeSummary({
            error_items: [
              { employee_code: "1", name: "ROSSI", error: "login fallito" },
              { employee_code: "2", name: "BIANCHI", error: "" },
            ],
          }),
        ),
      );
    });

    expect(await screen.findByText("2 casi caricati dal summary")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Carica falliti" })).not.toBeInTheDocument();
    expect(screen.getByText("1 · ROSSI")).toBeInTheDocument();
    expect(screen.getByText("login fallito")).toBeInTheDocument();
    expect(screen.getByText("Errore non disponibile")).toBeInTheDocument();

    const allPending = deferred<PresenzeSyncJob>();
    mocks.retrySelectedPresenzeSyncJob.mockReturnValueOnce(allPending.promise);
    fireEvent.click(screen.getByRole("button", { name: "Riprova tutti i falliti" }));
    expect(mocks.retrySelectedPresenzeSyncJob).toHaveBeenCalledWith("token", "job-fail", { employee_codes: ["1", "2"] });
    const busyAll = await screen.findByRole("button", { name: "Riprovo..." });
    expect(busyAll).toBeDisabled();
    expect(screen.getAllByRole("button", { name: "Riprova questo caso" })).toHaveLength(2);
    await act(async () => {
      allPending.resolve(makeJob());
    });
    expect(await screen.findByText("Retry avviato per 2 collaboratori falliti del job job-fail.")).toBeInTheDocument();

    const singlePending = deferred<PresenzeSyncJob>();
    mocks.retrySelectedPresenzeSyncJob.mockReturnValueOnce(singlePending.promise);
    fireEvent.click(screen.getAllByRole("button", { name: "Riprova questo caso" })[1]);
    expect(mocks.retrySelectedPresenzeSyncJob).toHaveBeenLastCalledWith("token", "job-fail", { employee_codes: ["2"] });
    expect(await screen.findByRole("button", { name: "Riprovo..." })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Riprova tutti i falliti" })).not.toBeDisabled();
    await act(async () => {
      singlePending.resolve(makeJob());
    });
    expect(await screen.findByText("Retry avviato per 2 · BIANCHI.")).toBeInTheDocument();

    mocks.retrySelectedPresenzeSyncJob.mockRejectedValueOnce(new Error("retry mirato negato"));
    fireEvent.click(screen.getAllByRole("button", { name: "Riprova questo caso" })[0]);
    expect(await screen.findByText("retry mirato negato")).toBeInTheDocument();
    mocks.retrySelectedPresenzeSyncJob.mockRejectedValueOnce(false);
    fireEvent.click(screen.getByRole("button", { name: "Riprova tutti i falliti" }));
    expect(await screen.findByText("Errore retry mirato sync giornaliere")).toBeInTheDocument();
  });

  test("summary variants: empty, single item, missing items and load errors", async () => {
    mocks.listPresenzeSyncJobs.mockResolvedValue([
      makeJob({ id: "job-a", status: "failed", json_artifact_path: "/tmp/sync/job-a.json", params_json: { progress: { failed_collaborators: 1 } } }),
      makeJob({ id: "job-b", status: "failed", json_artifact_path: "/tmp/sync/job-b.json", params_json: { progress: { failed_collaborators: 1 } } }),
      makeJob({ id: "job-c", status: "failed", json_artifact_path: "/tmp/sync/job-c.json", params_json: { progress: { failed_collaborators: 1 } } }),
    ]);
    render(<PresenzeSyncWorkspace />);
    await screen.findAllByRole("button", { name: "Carica falliti" });

    mocks.downloadPresenzeSyncArtifact.mockRejectedValueOnce(new Error("summary assente"));
    fireEvent.click(within(jobCard("job-a")).getByRole("button", { name: "Carica falliti" }));
    expect(await screen.findByText("summary assente")).toBeInTheDocument();
    mocks.downloadPresenzeSyncArtifact.mockRejectedValueOnce("x");
    fireEvent.click(within(jobCard("job-a")).getByRole("button", { name: "Carica falliti" }));
    expect(await screen.findByText("Errore caricamento summary sync giornaliere")).toBeInTheDocument();

    mocks.downloadPresenzeSyncArtifact.mockResolvedValueOnce(summaryBlob(makeSummary({ error_items: [] })));
    fireEvent.click(within(jobCard("job-a")).getByRole("button", { name: "Carica falliti" }));
    expect(await within(jobCard("job-a")).findByText("0 casi caricati dal summary")).toBeInTheDocument();
    expect(within(jobCard("job-a")).getByText("Il summary non contiene errori retryabili.")).toBeInTheDocument();
    expect(within(jobCard("job-a")).queryByRole("button", { name: "Riprova tutti i falliti" })).not.toBeInTheDocument();

    mocks.downloadPresenzeSyncArtifact.mockResolvedValueOnce(
      summaryBlob(makeSummary({ error_items: [{ employee_code: "5", name: "VERDI", error: "x" }] })),
    );
    fireEvent.click(within(jobCard("job-b")).getByRole("button", { name: "Carica falliti" }));
    expect(await within(jobCard("job-b")).findByText("1 casi caricati dal summary")).toBeInTheDocument();
    expect(within(jobCard("job-b")).queryByRole("button", { name: "Riprova tutti i falliti" })).not.toBeInTheDocument();
    expect(within(jobCard("job-b")).getByRole("button", { name: "Riprova questo caso" })).toBeInTheDocument();

    const withoutItems: Partial<PresenzeSyncJobSummary> = makeSummary();
    delete withoutItems.error_items;
    mocks.downloadPresenzeSyncArtifact.mockResolvedValueOnce(summaryBlob(withoutItems));
    fireEvent.click(within(jobCard("job-c")).getByRole("button", { name: "Carica falliti" }));
    expect(await within(jobCard("job-c")).findByText("0 casi caricati dal summary")).toBeInTheDocument();
  });

  test("every job handler is a no-op once the token disappears", async () => {
    mocks.listPresenzeSyncJobs.mockResolvedValue([
      makeJob({ id: "job-run", status: "running", json_artifact_path: "/tmp/sync/job-run.json" }),
      makeJob({ id: "job-fail", status: "failed", json_artifact_path: "/tmp/sync/job-fail.json", params_json: { progress: { failed_collaborators: 1 } } }),
      makeJob({ id: "job-other", status: "completed", json_artifact_path: "/tmp/sync/job-other.json", params_json: { progress: { failed_collaborators: 1 } } }),
    ]);
    mocks.downloadPresenzeSyncArtifact.mockResolvedValueOnce(
      summaryBlob(makeSummary({ error_items: [{ employee_code: "1", name: "ROSSI", error: "x" }] })),
    );
    render(<PresenzeSyncWorkspace />);
    await screen.findAllByRole("button", { name: "Carica falliti" });
    fireEvent.click(within(jobCard("job-fail")).getByRole("button", { name: "Carica falliti" }));
    await screen.findByRole("button", { name: "Riprova questo caso" });
    mocks.downloadPresenzeSyncArtifact.mockClear();

    mocks.getStoredAccessToken.mockReturnValue(null);
    fireEvent.click(screen.getByRole("button", { name: "Attiva sync automatica" }));
    fireEvent.click(screen.getByRole("button", { name: "Avvia sync live" }));
    fireEvent.click(screen.getByRole("button", { name: "Annulla job" }));
    fireEvent.click(screen.getByRole("button", { name: "Riprova" }));
    fireEvent.click(within(jobCard("job-fail")).getByRole("button", { name: "Elimina" }));
    fireEvent.click(within(jobCard("job-fail")).getByRole("button", { name: "Scarica JSON" }));
    fireEvent.click(within(jobCard("job-other")).getByRole("button", { name: "Carica falliti" }));
    fireEvent.click(screen.getByRole("button", { name: "Riprova questo caso" }));

    expect(mocks.updatePresenzeAutoSyncConfig).not.toHaveBeenCalled();
    expect(mocks.createPresenzeSyncJob).not.toHaveBeenCalled();
    expect(mocks.cancelPresenzeSyncJob).not.toHaveBeenCalled();
    expect(mocks.retryPresenzeSyncJob).not.toHaveBeenCalled();
    expect(mocks.deletePresenzeSyncJob).not.toHaveBeenCalled();
    expect(mocks.downloadPresenzeSyncArtifact).not.toHaveBeenCalled();
    expect(mocks.retrySelectedPresenzeSyncJob).not.toHaveBeenCalled();
  });
});
