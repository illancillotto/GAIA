import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { deriveSyncJobProgress, isSyncJobActive, type SyncJobProgressView } from "@/components/presenze/presenze-sync-helpers";
import { PresenzeSyncWorkspace } from "@/components/presenze/presenze-sync-workspace";
import {
  createAutoSyncActions,
  createSyncArtifactActions,
  createSyncJobActions,
  usePresenzeSyncDerived,
  type PresenzeSyncJobActions,
  type PresenzeSyncState,
} from "@/components/presenze/use-presenze-sync-workspace";
import type { PresenzeAutoSyncConfig, PresenzeCredential, PresenzeSyncJob, PresenzeSyncJobProgress } from "@/types/api";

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

vi.mock("@/lib/auth", () => ({ getStoredAccessToken: mocks.getStoredAccessToken }));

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
    records_imported: 0,
    records_skipped: 0,
    records_errors: 0,
    json_artifact_path: null,
    worker_log_path: null,
    worker_pid: null,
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

function makeCredential(overrides: Partial<PresenzeCredential> = {}): PresenzeCredential {
  return {
    id: 4,
    application_user_id: 1,
    label: "Ufficio HR",
    username: "hr",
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
    schedule_times: ["06:00"],
    ...overrides,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

// Registra in un unico giornale setter, API e refresh: l'asserzione sull'intero array fissa l'ordine reale, compresi
// gli `await` (ogni passo asincrono cede il controllo fra "start" ed "end").
function recordingState(overrides: Partial<PresenzeSyncState> = {}) {
  const journal: string[] = [];
  const setter = (name: string) =>
    vi.fn((value: unknown) => {
      journal.push(`${name} ${typeof value === "function" ? "<updater>" : JSON.stringify(value)}`);
    });
  const refreshSyncState = vi.fn(async () => {
    journal.push("refresh start");
    await Promise.resolve();
    journal.push("refresh end");
  });
  const state = {
    year: "2026",
    month: "03",
    credentialId: "4",
    collaboratorLimit: "",
    autoSyncConfig: null,
    refreshSyncState,
    setError: setter("setError"),
    setSuccess: setter("setSuccess"),
    setIsSubmitting: setter("setIsSubmitting"),
    setIsSavingAutoSync: setter("setIsSavingAutoSync"),
    setRetryingJobId: setter("setRetryingJobId"),
    setRetryingSelectedKey: setter("setRetryingSelectedKey"),
    setCancellingJobId: setter("setCancellingJobId"),
    setDeletingJobId: setter("setDeletingJobId"),
    setDownloadingArtifact: setter("setDownloadingArtifact"),
    setLoadingSummaryJobId: setter("setLoadingSummaryJobId"),
    setAutoSyncConfig: setter("setAutoSyncConfig"),
    setJobSummaries: setter("setJobSummaries"),
    ...overrides,
  } as unknown as PresenzeSyncState;
  return { state, journal, refreshSyncState };
}

function resolvesWith(journal: string[], value: unknown) {
  return async () => {
    journal.push("api start");
    await Promise.resolve();
    journal.push("api end");
    return value;
  };
}

function rejectsWith(journal: string[], reason: unknown) {
  return async () => {
    journal.push("api start");
    await Promise.resolve();
    throw reason;
  };
}

function rejectRefresh(state: PresenzeSyncState, journal: string[], reason: unknown) {
  vi.mocked(state.refreshSyncState).mockImplementation(async () => {
    journal.push("refresh start");
    await Promise.resolve();
    throw reason;
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getStoredAccessToken.mockReturnValue("token");
  mocks.listPresenzeSyncJobs.mockResolvedValue([]);
  mocks.listPresenzeCredentials.mockResolvedValue([makeCredential()]);
  mocks.getPresenzeAutoSyncConfig.mockResolvedValue(makeConfig());
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("deriveSyncJobProgress", () => {
  const blank: SyncJobProgressView = {
    currentIndex: null,
    totalCollaborators: null,
    currentEmployee: "",
    completedCollaborators: 0,
    failedCollaborators: 0,
    progressSummary: null,
  };

  test.each<[string, unknown]>([
    ["undefined", undefined],
    ["null", null],
    ["zero", 0],
    ["stringa vuota", ""],
    ["false", false],
    ["oggetto vuoto", {}],
  ])("progress assente (%s) produce la vista vuota", (_label, progress) => {
    expect(deriveSyncJobProgress(progress as PresenzeSyncJobProgress | undefined)).toStrictEqual(blank);
  });

  test.each<[string, Record<string, unknown>, Partial<SyncJobProgressView>]>([
    ["index presente", { index: 3 }, { currentIndex: 3 }],
    ["index zero resta zero", { index: 0 }, { currentIndex: 0 }],
    ["index null diventa null", { index: null }, { currentIndex: null }],
    ["total prevale su total_collaborators", { total: 3, total_collaborators: 9 }, { totalCollaborators: 3 }],
    ["total zero non cede a total_collaborators", { total: 0, total_collaborators: 9 }, { totalCollaborators: 0 }],
    ["total null cede a total_collaborators", { total: null, total_collaborators: 9 }, { totalCollaborators: 9 }],
    ["solo total_collaborators", { total_collaborators: 9 }, { totalCollaborators: 9 }],
    ["total_collaborators zero resta zero", { total_collaborators: 0 }, { totalCollaborators: 0 }],
    ["completati valorizzati", { completed_collaborators: 7 }, { completedCollaborators: 7 }],
    ["completati null diventano zero", { completed_collaborators: null }, { completedCollaborators: 0 }],
    ["failed prevale su error_count", { failed_collaborators: 2, error_count: 8 }, { failedCollaborators: 2 }],
    ["failed zero non cede a error_count", { failed_collaborators: 0, error_count: 8 }, { failedCollaborators: 0 }],
    ["failed null cede a error_count", { failed_collaborators: null, error_count: 8 }, { failedCollaborators: 8 }],
    ["solo error_count", { error_count: 8 }, { failedCollaborators: 8 }],
    ["error_count null diventa zero", { error_count: null }, { failedCollaborators: 0 }],
  ])("contatori: %s", (_label, progress, expected) => {
    expect(deriveSyncJobProgress(progress as PresenzeSyncJobProgress)).toStrictEqual({ ...blank, ...expected });
  });

  test.each<[string, Record<string, unknown>, string]>([
    ["codice e nome in quest'ordine", { employee_code: "1854", name: "AMADU" }, "1854 · AMADU"],
    ["codice e nome prevalgono sul collaboratore corrente", { employee_code: "1", name: "A", current_collaborator: "X" }, "1 · A"],
    ["codice e nome oggetto passano da safeProgressText", { employee_code: { phase: "c" }, name: { type: "n" } }, "c · n"],
    ["solo codice cede al collaboratore corrente", { employee_code: "1", current_collaborator: "X" }, "X"],
    ["solo nome cede al collaboratore corrente", { name: "A", current_collaborator: "X" }, "X"],
    ["codice vuoto cede al collaboratore corrente", { employee_code: "", name: "A", current_collaborator: "X" }, "X"],
    ["collaboratore corrente assente resta vuoto", { employee_code: "1" }, ""],
    ["collaboratore corrente null resta vuoto", { current_collaborator: null }, ""],
    ["collaboratore corrente oggetto", { current_collaborator: { employee_code: "9", name: "Z" } }, "9 · Z"],
    ["collaboratore corrente numerico zero", { current_collaborator: 0 }, "0"],
  ])("collaboratore: %s", (_label, progress, currentEmployee) => {
    expect(deriveSyncJobProgress(progress as PresenzeSyncJobProgress).currentEmployee).toBe(currentEmployee);
  });

  test.each<[string, Record<string, unknown>, string | null]>([
    ["indice e totale", { index: 2, total: 5 }, "Avanzamento 2/5"],
    ["indice e total_collaborators", { index: 2, total_collaborators: 9 }, "Avanzamento 2/9"],
    ["avanzamento prevale sull'evento", { index: 2, total: 5, last_event: "x" }, "Avanzamento 2/5"],
    ["indice zero cede all'evento", { index: 0, total: 5, last_event: "x" }, "Evento x"],
    ["totale zero cede all'evento", { index: 2, total: 0, last_event: "x" }, "Evento x"],
    ["solo indice cede all'evento", { index: 2, last_event: "x" }, "Evento x"],
    ["solo totale cede all'evento", { total: 5, last_event: "x" }, "Evento x"],
    ["solo indice senza evento", { index: 2 }, null],
    ["solo totale senza evento", { total: 5 }, null],
    ["indice zero senza evento", { index: 0, total: 5 }, null],
    ["evento vuoto", { last_event: "" }, null],
    ["evento oggetto passa da safeProgressText", { last_event: { phase: "fase" } }, "Evento fase"],
  ])("riepilogo: %s", (_label, progress, progressSummary) => {
    expect(deriveSyncJobProgress(progress as PresenzeSyncJobProgress).progressSummary).toBe(progressSummary);
  });
});

describe("isSyncJobActive", () => {
  test.each([
    ["running", true],
    ["pending", true],
    ["completed", false],
    ["failed", false],
    ["cancelled", false],
  ])("stato %s -> %s", (status, expected) => {
    expect(isSyncJobActive(makeJob({ status }))).toBe(expected);
  });
});

describe("usePresenzeSyncDerived", () => {
  function derive(partial: Partial<PresenzeSyncState>) {
    const state = { jobs: [], credentials: [], autoSyncConfig: null, ...partial } as unknown as PresenzeSyncState;
    return renderHook(() => usePresenzeSyncDerived(state)).result.current;
  }

  test.each<[string, string[], number | null]>([
    ["lista vuota", [], null],
    ["nessun job attivo", ["completed", "failed", "cancelled"], null],
    ["unico running", ["completed", "running"], 1],
    ["unico pending", ["failed", "pending"], 1],
    ["il primo in lista vince: running prima di pending", ["completed", "running", "pending"], 1],
    ["il primo in lista vince: pending prima di running", ["pending", "running"], 0],
    ["fra due running vince il primo", ["running", "running"], 0],
  ])("activeJob: %s", (_label, statuses, expectedIndex) => {
    const jobs = statuses.map((status, index) => makeJob({ id: `job-${index}`, status }));
    const { activeJob } = derive({ jobs });
    if (expectedIndex === null) {
      expect(activeJob).toBeNull();
    } else {
      expect(activeJob).toBe(jobs[expectedIndex]);
    }
  });

  test("conta completati e falliti per stato esatto", () => {
    const jobs = ["completed", "failed", "failed", "running", "completed", "completed", "pending"].map((status) => makeJob({ status }));
    expect(derive({ jobs })).toMatchObject({ completedJobs: 3, failedJobs: 2 });
  });

  test("filtra le credenziali attive", () => {
    const attiva = makeCredential({ id: 5 });
    const credentials = [makeCredential({ id: 4, active: false }), attiva];
    expect(derive({ credentials }).activeCredentials).toStrictEqual([attiva]);
  });

  test.each<[string, PresenzeAutoSyncConfig | null, number | null]>([
    ["senza configurazione", null, null],
    ["configurazione senza credenziale", makeConfig(), null],
    ["credenziale non in lista", makeConfig({ credential_id: 99 }), null],
    ["credenziale disattiva ancora risolta", makeConfig({ credential_id: 4 }), 0],
    ["credenziale attiva", makeConfig({ credential_id: 5 }), 1],
  ])("autoSyncCredential: %s", (_label, autoSyncConfig, expectedIndex) => {
    const credentials = [makeCredential({ id: 4, active: false }), makeCredential({ id: 5 })];
    const { autoSyncCredential } = derive({ credentials, autoSyncConfig });
    expect(autoSyncCredential).toBe(expectedIndex === null ? null : credentials[expectedIndex]);
  });
});

describe("runSyncJobMutation: ordine di busy, API, refresh e messaggi", () => {
  type MutationCase = {
    name: string;
    invoke: (actions: PresenzeSyncJobActions) => Promise<void>;
    setter: string;
    busyKey: string;
    api: ReturnType<typeof vi.fn>;
    apiArgs: unknown[];
    successLabel: string;
    fallback: string;
  };

  const cases: MutationCase[] = [
    {
      name: "retry",
      invoke: (actions) => actions.handleRetry("job-9"),
      setter: "setRetryingJobId",
      busyKey: "job-9",
      api: mocks.retryPresenzeSyncJob,
      apiArgs: ["token", "job-9"],
      successLabel: "Retry avviato per job job-9.",
      fallback: "Errore retry sync giornaliere",
    },
    {
      name: "cancel",
      invoke: (actions) => actions.handleCancel("job-9"),
      setter: "setCancellingJobId",
      busyKey: "job-9",
      api: mocks.cancelPresenzeSyncJob,
      apiArgs: ["token", "job-9"],
      successLabel: "Job job-9 annullato.",
      fallback: "Errore annullamento sync giornaliere",
    },
    {
      name: "delete",
      invoke: (actions) => actions.handleDelete("job-9"),
      setter: "setDeletingJobId",
      busyKey: "job-9",
      api: mocks.deletePresenzeSyncJob,
      apiArgs: ["token", "job-9"],
      successLabel: "Job job-9 eliminato.",
      fallback: "Errore eliminazione job sync giornaliere",
    },
    {
      name: "retry selezionati",
      invoke: (actions) => actions.handleRetrySelected("job-9", ["11", "22"], "Retry di due casi."),
      setter: "setRetryingSelectedKey",
      busyKey: "job-9:11,22",
      api: mocks.retrySelectedPresenzeSyncJob,
      apiArgs: ["token", "job-9", { employee_codes: ["11", "22"] }],
      successLabel: "Retry di due casi.",
      fallback: "Errore retry mirato sync giornaliere",
    },
  ];

  const opening = (item: MutationCase) => [`${item.setter} ${JSON.stringify(item.busyKey)}`, "setError null", "setSuccess null", "api start"];

  test.each(cases)("$name: API, poi refresh atteso, poi successo, infine busy spento", async (item) => {
    const { state, journal } = recordingState();
    item.api.mockImplementation(resolvesWith(journal, {}));

    await item.invoke(createSyncJobActions(state));

    expect(item.api.mock.calls).toStrictEqual([item.apiArgs]);
    expect(journal).toStrictEqual([
      ...opening(item),
      "api end",
      "refresh start",
      "refresh end",
      `setSuccess ${JSON.stringify(item.successLabel)}`,
      `${item.setter} null`,
    ]);
  });

  test.each(cases)("$name: errore API senza refresh ne successo", async (item) => {
    const { state, journal, refreshSyncState } = recordingState();
    item.api.mockImplementation(rejectsWith(journal, new Error("portale giu")));

    await item.invoke(createSyncJobActions(state));

    expect(refreshSyncState).not.toHaveBeenCalled();
    expect(journal).toStrictEqual([...opening(item), 'setError "portale giu"', `${item.setter} null`]);
  });

  test.each(cases)("$name: rifiuto non Error usa il fallback", async (item) => {
    const { state, journal } = recordingState();
    item.api.mockImplementation(rejectsWith(journal, "boom"));

    await item.invoke(createSyncJobActions(state));

    expect(journal).toStrictEqual([...opening(item), `setError ${JSON.stringify(item.fallback)}`, `${item.setter} null`]);
  });

  test.each(cases)("$name: refresh rifiutato non pubblica il successo", async (item) => {
    const { state, journal } = recordingState();
    item.api.mockImplementation(resolvesWith(journal, {}));
    rejectRefresh(state, journal, new Error("refresh ko"));

    await item.invoke(createSyncJobActions(state));

    expect(journal).toStrictEqual([...opening(item), "api end", "refresh start", 'setError "refresh ko"', `${item.setter} null`]);
  });

  test.each(cases)("$name: senza token non tocca nulla", async (item) => {
    mocks.getStoredAccessToken.mockReturnValue(null);
    const { state, journal } = recordingState();

    await item.invoke(createSyncJobActions(state));

    expect(item.api).not.toHaveBeenCalled();
    expect(journal).toStrictEqual([]);
  });
});

describe("handleCreateJob", () => {
  const opening = ["setIsSubmitting true", "setError null", "setSuccess null"];

  test.each<[string, Partial<PresenzeSyncState>, Record<string, unknown>]>([
    ["senza limite", {}, { year: 2026, month: 3, credential_id: 4, collaborator_limit: null }],
    [
      "con limite",
      { year: "2025", month: "11", credentialId: "7", collaboratorLimit: "10" },
      { year: 2025, month: 11, credential_id: 7, collaborator_limit: 10 },
    ],
  ])("%s: payload, refresh atteso e poi successo", async (_label, overrides, payload) => {
    const { state, journal } = recordingState(overrides);
    mocks.createPresenzeSyncJob.mockImplementation(resolvesWith(journal, { period_start: "2026-03-01" }));

    await createSyncJobActions(state).handleCreateJob();

    expect(mocks.createPresenzeSyncJob.mock.calls).toStrictEqual([["token", payload]]);
    expect(journal).toStrictEqual([
      ...opening,
      "api start",
      "api end",
      "refresh start",
      "refresh end",
      'setSuccess "Job live sync creato per 2026-03."',
      "setIsSubmitting false",
    ]);
  });

  test("refresh rifiutato non pubblica il successo", async () => {
    const { state, journal } = recordingState();
    mocks.createPresenzeSyncJob.mockImplementation(resolvesWith(journal, { period_start: "2026-03-01" }));
    rejectRefresh(state, journal, new Error("refresh ko"));

    await createSyncJobActions(state).handleCreateJob();

    expect(journal).toStrictEqual([...opening, "api start", "api end", "refresh start", 'setError "refresh ko"', "setIsSubmitting false"]);
  });

  test("errore API senza refresh", async () => {
    const { state, journal, refreshSyncState } = recordingState();
    mocks.createPresenzeSyncJob.mockImplementation(rejectsWith(journal, new Error("worker occupato")));

    await createSyncJobActions(state).handleCreateJob();

    expect(refreshSyncState).not.toHaveBeenCalled();
    expect(journal).toStrictEqual([...opening, "api start", 'setError "worker occupato"', "setIsSubmitting false"]);
  });

  test("senza credenziale si ferma prima dell'API", async () => {
    const { state, journal } = recordingState({ credentialId: "" });

    await createSyncJobActions(state).handleCreateJob();

    expect(mocks.createPresenzeSyncJob).not.toHaveBeenCalled();
    expect(journal).toStrictEqual([...opening, 'setError "Seleziona una credenziale attiva prima di avviare la sync."', "setIsSubmitting false"]);
  });
});

describe("createAutoSyncActions", () => {
  const opening = ["setIsSavingAutoSync true", "setError null", "setSuccess null"];
  const blockedMessage = 'setError "Seleziona una credenziale attiva prima di attivare la sync automatica."';

  test.each<[string, boolean, PresenzeAutoSyncConfig | null, string, number | null, number | null, string]>([
    ["attiva con credenziale della configurazione", true, makeConfig({ credential_id: 6 }), "4", 6, null, "Sync automatica attivata."],
    ["attiva con credenziale selezionata", true, makeConfig(), "4", 4, null, "Sync automatica attivata."],
    ["attiva senza configurazione", true, null, "4", 4, null, "Sync automatica attivata."],
    ["disattiva senza credenziale", false, makeConfig(), "", null, null, "Sync automatica disattivata."],
    ["disattiva conserva credenziale zero", false, makeConfig({ credential_id: 0 }), "4", 0, null, "Sync automatica disattivata."],
    ["conserva il limite", true, makeConfig({ credential_id: 6, collaborator_limit: 25 }), "", 6, 25, "Sync automatica attivata."],
    ["conserva il limite zero", true, makeConfig({ credential_id: 6, collaborator_limit: 0 }), "", 6, 0, "Sync automatica attivata."],
  ])("%s", async (_label, nextEnabled, autoSyncConfig, credentialId, expectedCredential, expectedLimit, message) => {
    const { state, journal } = recordingState({ autoSyncConfig, credentialId });
    mocks.updatePresenzeAutoSyncConfig.mockImplementation(resolvesWith(journal, makeConfig()));

    await createAutoSyncActions(state).handleToggleAutoSync(nextEnabled);

    expect(mocks.updatePresenzeAutoSyncConfig.mock.calls).toStrictEqual([
      ["token", { job_enabled: nextEnabled, credential_id: expectedCredential, collaborator_limit: expectedLimit }],
    ]);
    expect(journal).toStrictEqual([
      ...opening,
      "api start",
      "api end",
      `setAutoSyncConfig ${JSON.stringify(makeConfig())}`,
      `setSuccess ${JSON.stringify(message)}`,
      "setIsSavingAutoSync false",
    ]);
  });

  test.each<[string, PresenzeAutoSyncConfig | null, string]>([
    ["senza configurazione e senza selezione", null, ""],
    ["configurazione vuota e senza selezione", makeConfig(), ""],
    ["credenziale zero della configurazione", makeConfig({ credential_id: 0 }), "4"],
  ])("attivazione bloccata: %s", async (_label, autoSyncConfig, credentialId) => {
    const { state, journal } = recordingState({ autoSyncConfig, credentialId });

    await createAutoSyncActions(state).handleToggleAutoSync(true);

    expect(mocks.updatePresenzeAutoSyncConfig).not.toHaveBeenCalled();
    expect(journal).toStrictEqual([...opening, blockedMessage, "setIsSavingAutoSync false"]);
  });

  test.each<[string, PresenzeAutoSyncConfig | null, string, PresenzeAutoSyncConfig | null]>([
    ["nessuna configurazione", null, "7", null],
    ["nuova credenziale", makeConfig({ collaborator_limit: 3 }), "7", makeConfig({ collaborator_limit: 3, credential_id: 7 })],
    ["selezione vuota azzera a null", makeConfig({ credential_id: 7 }), "", makeConfig({ credential_id: null })],
  ])("cambio credenziale: %s", (_label, current, nextCredentialId, expected) => {
    const { state } = recordingState();

    createAutoSyncActions(state).handleAutoSyncCredentialChange(nextCredentialId);

    const updater = vi.mocked(state.setAutoSyncConfig).mock.calls[0][0] as (value: PresenzeAutoSyncConfig | null) => PresenzeAutoSyncConfig | null;
    expect(updater(current)).toStrictEqual(expected);
  });
});

describe("createSyncArtifactActions: pulizia iniziale", () => {
  const originalCreateObjectURL = window.URL.createObjectURL;
  const originalRevokeObjectURL = window.URL.revokeObjectURL;

  afterEach(() => {
    window.URL.createObjectURL = originalCreateObjectURL;
    window.URL.revokeObjectURL = originalRevokeObjectURL;
  });

  test("il download azzera l'errore ma conserva il successo", async () => {
    const { state, journal } = recordingState();
    window.URL.createObjectURL = vi.fn(() => "blob:artifact");
    window.URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    mocks.downloadPresenzeSyncArtifact.mockImplementation(resolvesWith(journal, {}));

    await createSyncArtifactActions(state).handleDownloadArtifact("job-9", {
      name: "log",
      idleLabel: "Scarica log",
      busyLabel: "Log...",
      extension: "log",
    });

    expect(journal).toStrictEqual(['setDownloadingArtifact "job-9:log"', "setError null", "api start", "api end", "setDownloadingArtifact null"]);
  });

  test("il summary azzera l'errore e conserva il successo", async () => {
    const { state, journal } = recordingState();
    const blob = { text: async () => JSON.stringify({ sync_job_id: "job-9" }) };
    mocks.downloadPresenzeSyncArtifact.mockImplementation(resolvesWith(journal, blob));

    await createSyncArtifactActions(state).handleLoadSummary("job-9");

    expect(journal).toStrictEqual([
      'setLoadingSummaryJobId "job-9"',
      "setError null",
      "api start",
      "api end",
      "setJobSummaries <updater>",
      "setLoadingSummaryJobId null",
    ]);
  });
});

describe("PresenzeSyncWorkspace: superfici collegate", () => {
  test.each<[string, string[], string, string, string]>([
    ["nessun attivo", ["completed"], "Nessun job attivo", "Puoi avviare una nuova sync live dal pannello sotto.", "border-white/80"],
    ["running", ["completed", "running", "pending"], "Job attivo: running", "job-1 · periodo 2026-05-01 / 2026-05-31", "border-amber-200"],
    ["pending per primo", ["pending", "running"], "Job attivo: pending", "job-0 · periodo 2026-05-01 / 2026-05-31", "border-amber-200"],
  ])("avviso del job attivo: %s", async (_label, statuses, title, description, toneClass) => {
    mocks.listPresenzeSyncJobs.mockResolvedValue(statuses.map((status, index) => makeJob({ id: `job-${index}`, status })));

    render(<PresenzeSyncWorkspace />);

    await waitFor(() => expect(screen.getByText(title)).toBeInTheDocument());
    expect(screen.getByText(description)).toBeInTheDocument();
    expect(screen.getByText(title).parentElement).toHaveClass(toneClass);
  });

  test.each<[string, string, string, ReturnType<typeof vi.fn>, string]>([
    ["failed", "Riprova", "Riprendo...", mocks.retryPresenzeSyncJob, "Retry avviato per job job-1."],
    ["running", "Annulla job", "Stop...", mocks.cancelPresenzeSyncJob, "Job job-1 annullato."],
    ["failed", "Elimina", "Elimino...", mocks.deletePresenzeSyncJob, "Job job-1 eliminato."],
  ])("job %s, %s: il successo compare solo a refresh concluso", async (status, idleLabel, busyLabel, api, successLabel) => {
    mocks.listPresenzeSyncJobs.mockResolvedValue([makeJob({ status })]);
    render(<PresenzeSyncWorkspace />);
    const button = await screen.findByRole("button", { name: idleLabel });
    const refresh = deferred<PresenzeSyncJob[]>();
    api.mockResolvedValueOnce({});
    mocks.listPresenzeSyncJobs.mockReturnValueOnce(refresh.promise);

    fireEvent.click(button);

    await waitFor(() => expect(mocks.listPresenzeSyncJobs).toHaveBeenCalledTimes(2));
    expect(screen.getByRole("button", { name: busyLabel })).toBeDisabled();
    expect(screen.queryByText(successLabel)).not.toBeInTheDocument();

    await act(async () => {
      refresh.resolve([makeJob({ status })]);
    });

    expect(await screen.findByText(successLabel)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: idleLabel })).toBeEnabled();
  });

  test("le opzioni disattive sono disabilitate in entrambe le select", async () => {
    mocks.listPresenzeCredentials.mockResolvedValue([
      makeCredential({ id: 4, label: "Vecchia", active: false }),
      makeCredential({ id: 5, label: "Nuova", active: true }),
    ]);

    render(<PresenzeSyncWorkspace />);

    await waitFor(() => expect(screen.getAllByRole("combobox")[1]).toHaveValue("5"));
    const enabledByValue = screen
      .getAllByRole("combobox")
      .map((select) => Array.from((select as HTMLSelectElement).options).map((option) => [option.value, option.disabled]));
    expect(enabledByValue).toStrictEqual([
      [
        ["", false],
        ["4", true],
        ["5", false],
      ],
      [
        ["4", true],
        ["5", false],
      ],
    ]);
  });

  test("la credenziale automatica con id zero resta selezionata", async () => {
    mocks.listPresenzeCredentials.mockResolvedValue([makeCredential({ id: 0, label: "Zero" }), makeCredential({ id: 4 })]);
    mocks.getPresenzeAutoSyncConfig.mockResolvedValue(makeConfig({ credential_id: 0 }));

    render(<PresenzeSyncWorkspace />);

    await waitFor(() => expect(screen.getAllByRole("combobox")[0]).toHaveValue("0"));
  });
});
