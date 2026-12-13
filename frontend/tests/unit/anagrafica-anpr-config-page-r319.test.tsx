import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import AnprConfigPage from "@/app/anagrafica/anpr-config/page";
import { formatDateTime } from "@/lib/presentation";
import type { AnprJobTriggerResult, AnprSyncConfig } from "@/types/api";

const mocks = vi.hoisted(() => ({
  getUtenzeAnprConfig: vi.fn(),
  getUtenzeAnprJobStatus: vi.fn(),
  triggerUtenzeAnprJob: vi.fn(),
  updateUtenzeAnprConfig: vi.fn(),
  role: { value: "admin" },
}));

vi.mock("@/lib/api", () => ({
  getUtenzeAnprConfig: mocks.getUtenzeAnprConfig,
  getUtenzeAnprJobStatus: mocks.getUtenzeAnprJobStatus,
  triggerUtenzeAnprJob: mocks.triggerUtenzeAnprJob,
  updateUtenzeAnprConfig: mocks.updateUtenzeAnprConfig,
}));

vi.mock("@/components/utenze/anagrafica-module-page", () => ({
  AnagraficaModulePage: ({
    title,
    children,
  }: {
    title: string;
    children: (context: { token: string; currentUser: { role: string }; grantedSectionKeys: string[] }) => ReactNode;
  }) => (
    <main data-testid="module-page" data-title={title}>
      {children({ token: "token-1", currentUser: { role: mocks.role.value }, grantedSectionKeys: [] })}
    </main>
  ),
}));

const POLLING_INTERVAL_MS = 30_000;

function makeConfig(overrides: Partial<AnprSyncConfig> = {}): AnprSyncConfig {
  return {
    max_calls_per_day: 100,
    job_enabled: true,
    job_cron: "0 2 * * *",
    lookback_years: 3,
    retry_not_found_days: 30,
    updated_at: "2026-10-01T08:30:00Z",
    ...overrides,
  };
}

function makeStatus(overrides: Partial<AnprJobTriggerResult> = {}): AnprJobTriggerResult {
  return {
    started_at: "2026-10-20T02:00:00Z",
    subjects_processed: 12,
    deceased_found: 2,
    errors: 1,
    calls_used: 15,
    message: "job completed",
    ...overrides,
  };
}

const IDLE_STATUS = makeStatus({
  message: "job idle",
  subjects_processed: 0,
  deceased_found: 0,
  errors: 0,
  calls_used: 0,
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function input(label: string): HTMLInputElement {
  return screen.getByLabelText(label) as HTMLInputElement;
}

function saveButton(): HTMLButtonElement {
  return screen.getByRole("button", { name: /Salva configurazione|Salvataggio\.\.\./ }) as HTMLButtonElement;
}

function triggerButton(): HTMLButtonElement {
  return screen.getByRole("button", { name: /Esegui ora|Avvio in corso\.\.\./ }) as HTMLButtonElement;
}

function metricValue(label: string): string | null {
  return screen.getByText(label).nextElementSibling?.textContent ?? null;
}

async function renderLoaded() {
  const view = render(<AnprConfigPage />);
  await waitFor(() => expect(input("Max chiamate/giorno").disabled).toBe(false));
  return view;
}

function capturePollingCallback(spy: ReturnType<typeof vi.spyOn>): () => void {
  const call = spy.mock.calls.find((args: unknown[]) => args[1] === POLLING_INTERVAL_MS);
  expect(call).toBeDefined();
  return call![0] as () => void;
}

beforeEach(() => {
  mocks.role.value = "admin";
  mocks.getUtenzeAnprConfig.mockReset().mockResolvedValue(makeConfig());
  mocks.getUtenzeAnprJobStatus.mockReset().mockResolvedValue(makeStatus());
  mocks.triggerUtenzeAnprJob.mockReset();
  mocks.updateUtenzeAnprConfig.mockReset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("AnprConfigPage role gating", () => {
  test.each(["operator", "viewer", ""])("role %j sees the unauthorized panel and triggers no API call", (role) => {
    mocks.role.value = role;
    const setIntervalSpy = vi.spyOn(window, "setInterval");

    render(<AnprConfigPage />);

    expect(screen.getByTestId("module-page").dataset.title).toBe("Configurazione ANPR");
    expect(screen.getByText("Accesso non autorizzato")).toBeTruthy();
    expect(screen.getByText("Solo gli amministratori possono gestire la configurazione ANPR.")).toBeTruthy();
    expect(screen.queryByText("Configurazione job")).toBeNull();
    expect(mocks.getUtenzeAnprConfig).not.toHaveBeenCalled();
    expect(mocks.getUtenzeAnprJobStatus).not.toHaveBeenCalled();
    expect(setIntervalSpy.mock.calls.some((args) => args[1] === POLLING_INTERVAL_MS)).toBe(false);
  });

  test.each(["admin", "super_admin"])("role %s loads config and job status with the token", async (role) => {
    mocks.role.value = role;

    await renderLoaded();

    expect(mocks.getUtenzeAnprConfig).toHaveBeenCalledWith("token-1");
    expect(mocks.getUtenzeAnprJobStatus).toHaveBeenCalledWith("token-1");
    expect(screen.queryByText("Accesso non autorizzato")).toBeNull();
    expect(input("Max chiamate/giorno").value).toBe("100");
    expect(input("Job abilitato").checked).toBe(true);
    expect(input("Cron job").value).toBe("0 2 * * *");
    expect(input("Lookback anni").value).toBe("3");
    expect(input("Retry not found (giorni)").value).toBe("30");
    expect(screen.getByText(`Ultimo aggiornamento: ${formatDateTime("2026-10-01T08:30:00Z")}`)).toBeTruthy();
    expect(screen.getByText(formatDateTime("2026-10-20T02:00:00Z"))).toBeTruthy();
    expect(screen.getByText("job completed")).toBeTruthy();
    expect(metricValue("Soggetti verificati")).toBe("12");
    expect(metricValue("Deceduti trovati")).toBe("2");
    expect(metricValue("Errori")).toBe("1");
    expect(metricValue("Chiamate usate")).toBe("15");
    expect(saveButton().disabled).toBe(true);
    expect(triggerButton().disabled).toBe(false);
    expect(screen.queryByText("Abilita il job per poter avviare l’esecuzione manuale.")).toBeNull();
  });
});

describe("AnprConfigPage loading", () => {
  test("disables the controls while loading and enables them once both requests settle", async () => {
    const config = deferred<AnprSyncConfig>();
    mocks.getUtenzeAnprConfig.mockReturnValue(config.promise);

    render(<AnprConfigPage />);

    expect(input("Max chiamate/giorno").disabled).toBe(true);
    expect(input("Max chiamate/giorno").value).toBe("");
    expect(input("Job abilitato").checked).toBe(false);
    expect(input("Cron job").value).toBe("");
    expect(screen.getByRole("button", { name: "Aggiorna" }).hasAttribute("disabled")).toBe(true);
    expect(triggerButton().disabled).toBe(true);
    expect(screen.getByText("Configurazione di default attiva.")).toBeTruthy();
    expect(screen.getByText("Nessuna esecuzione registrata")).toBeTruthy();
    expect(screen.getByText("Stato non disponibile")).toBeTruthy();
    expect(metricValue("Soggetti verificati")).toBe("0");

    await act(async () => {
      config.resolve(makeConfig({ updated_at: null }));
    });

    await waitFor(() => expect(input("Max chiamate/giorno").disabled).toBe(false));
    expect(screen.getByText("Configurazione di default attiva.")).toBeTruthy();
  });

  test("shows the Error message when loading fails and keeps the form empty", async () => {
    mocks.getUtenzeAnprConfig.mockRejectedValue(new Error("config down"));

    render(<AnprConfigPage />);

    expect(await screen.findByText("config down")).toBeTruthy();
    expect(screen.getByText("Errore configurazione")).toBeTruthy();
    await waitFor(() => expect(input("Max chiamate/giorno").disabled).toBe(false));
    expect(input("Max chiamate/giorno").value).toBe("");
    expect(saveButton().disabled).toBe(true);
    expect(triggerButton().disabled).toBe(true);
    expect(screen.getByText("Abilita il job per poter avviare l’esecuzione manuale.")).toBeTruthy();
    expect(screen.getByText("Stato non disponibile")).toBeTruthy();
  });

  test("uses the fallback message when loading rejects with a non-Error", async () => {
    mocks.getUtenzeAnprJobStatus.mockRejectedValue("boom");

    render(<AnprConfigPage />);

    expect(await screen.findByText("Impossibile caricare la configurazione ANPR")).toBeTruthy();
    await waitFor(() => expect(input("Max chiamate/giorno").disabled).toBe(false));
  });

  test("ignores field edits while the form state was never loaded", async () => {
    mocks.getUtenzeAnprConfig.mockRejectedValue(new Error("config down"));

    render(<AnprConfigPage />);
    await screen.findByText("config down");
    await waitFor(() => expect(input("Max chiamate/giorno").disabled).toBe(false));

    fireEvent.change(input("Max chiamate/giorno"), { target: { value: "50" } });
    fireEvent.click(input("Job abilitato"));
    fireEvent.change(input("Cron job"), { target: { value: "5 5 * * *" } });
    fireEvent.change(input("Lookback anni"), { target: { value: "4" } });
    fireEvent.change(input("Retry not found (giorni)"), { target: { value: "40" } });

    expect(input("Max chiamate/giorno").value).toBe("");
    expect(input("Job abilitato").checked).toBe(false);
    expect(input("Cron job").value).toBe("");
    expect(input("Lookback anni").value).toBe("");
    expect(input("Retry not found (giorni)").value).toBe("");
    expect(saveButton().disabled).toBe(true);
  });
});

describe("AnprConfigPage form validation and dirty state", () => {
  test.each([
    ["Max chiamate/giorno", "250", "250"],
    ["Max chiamate/giorno", "20000", "10000"],
    ["Max chiamate/giorno", "-4", "1"],
    ["Max chiamate/giorno", "", "1"],
    ["Lookback anni", "7", "7"],
    ["Lookback anni", "11", "10"],
    ["Lookback anni", "0", "1"],
    ["Lookback anni", "", "1"],
    ["Retry not found (giorni)", "90", "90"],
    ["Retry not found (giorni)", "400", "365"],
    ["Retry not found (giorni)", "-1", "1"],
    ["Retry not found (giorni)", "", "1"],
  ])("%s input %j is clamped to %s", async (label, raw, expected) => {
    await renderLoaded();

    fireEvent.change(input(label), { target: { value: raw } });

    expect(input(label).value).toBe(expected);
  });

  test.each([
    ["Max chiamate/giorno", "101"],
    ["Cron job", "0 3 * * *"],
    ["Lookback anni", "4"],
    ["Retry not found (giorni)", "31"],
  ])("editing %s marks the form dirty and reverting cleans it", async (label, value) => {
    await renderLoaded();
    const original = input(label).value;

    fireEvent.change(input(label), { target: { value } });
    expect(saveButton().disabled).toBe(false);

    fireEvent.change(input(label), { target: { value: original } });
    expect(saveButton().disabled).toBe(true);
  });

  test("toggling the job checkbox marks the form dirty and hides the manual trigger", async () => {
    await renderLoaded();

    fireEvent.click(input("Job abilitato"));

    expect(input("Job abilitato").checked).toBe(false);
    expect(saveButton().disabled).toBe(false);
    expect(triggerButton().disabled).toBe(true);
    expect(screen.getByText("Abilita il job per poter avviare l’esecuzione manuale.")).toBeTruthy();

    fireEvent.click(input("Job abilitato"));
    expect(saveButton().disabled).toBe(true);
    expect(triggerButton().disabled).toBe(false);
  });
});

describe("AnprConfigPage save", () => {
  test("sends the full payload with a trimmed cron and resets the form from the response", async () => {
    const saved = deferred<AnprSyncConfig>();
    mocks.updateUtenzeAnprConfig.mockReturnValue(saved.promise);
    await renderLoaded();

    fireEvent.change(input("Max chiamate/giorno"), { target: { value: "500" } });
    fireEvent.click(input("Job abilitato"));
    fireEvent.change(input("Cron job"), { target: { value: "  15 4 * * 1  " } });
    fireEvent.change(input("Lookback anni"), { target: { value: "5" } });
    fireEvent.change(input("Retry not found (giorni)"), { target: { value: "60" } });
    fireEvent.click(saveButton());

    expect(mocks.updateUtenzeAnprConfig).toHaveBeenCalledTimes(1);
    expect(mocks.updateUtenzeAnprConfig).toHaveBeenCalledWith("token-1", {
      max_calls_per_day: 500,
      job_enabled: false,
      job_cron: "15 4 * * 1",
      lookback_years: 5,
      retry_not_found_days: 60,
    });
    expect(Object.keys(mocks.updateUtenzeAnprConfig.mock.calls[0][1])).toEqual([
      "max_calls_per_day",
      "job_enabled",
      "job_cron",
      "lookback_years",
      "retry_not_found_days",
    ]);
    expect(saveButton().textContent).toBe("Salvataggio...");
    expect(saveButton().disabled).toBe(true);
    expect(input("Cron job").disabled).toBe(true);

    await act(async () => {
      saved.resolve(
        makeConfig({
          max_calls_per_day: 500,
          job_enabled: false,
          job_cron: "15 4 * * 1",
          lookback_years: 5,
          retry_not_found_days: 60,
          updated_at: "2026-10-21T09:00:00Z",
        }),
      );
    });

    expect(await screen.findByText("Configurazione ANPR aggiornata.")).toBeTruthy();
    expect(input("Cron job").value).toBe("15 4 * * 1");
    expect(saveButton().textContent).toBe("Salva configurazione");
    expect(saveButton().disabled).toBe(true);
    expect(screen.getByText(`Ultimo aggiornamento: ${formatDateTime("2026-10-21T09:00:00Z")}`)).toBeTruthy();
  });

  test.each([
    [new Error("save refused"), "save refused"],
    [{ detail: "x" }, "Impossibile salvare la configurazione ANPR"],
  ])("shows the save error %#", async (failure, message) => {
    mocks.updateUtenzeAnprConfig.mockRejectedValue(failure);
    await renderLoaded();

    fireEvent.change(input("Lookback anni"), { target: { value: "6" } });
    fireEvent.click(saveButton());

    expect(await screen.findByText(message)).toBeTruthy();
    expect(screen.queryByText("Configurazione ANPR aggiornata.")).toBeNull();
    await waitFor(() => expect(saveButton().textContent).toBe("Salva configurazione"));
    expect(input("Lookback anni").value).toBe("6");
    expect(saveButton().disabled).toBe(false);
  });

  test("a new save clears a previous error and success message", async () => {
    mocks.updateUtenzeAnprConfig.mockRejectedValueOnce(new Error("first failure")).mockResolvedValueOnce(makeConfig({ lookback_years: 6 }));
    await renderLoaded();

    fireEvent.change(input("Lookback anni"), { target: { value: "6" } });
    fireEvent.click(saveButton());
    expect(await screen.findByText("first failure")).toBeTruthy();
    await waitFor(() => expect(saveButton().disabled).toBe(false));

    fireEvent.click(saveButton());
    expect(screen.queryByText("first failure")).toBeNull();
    expect(await screen.findByText("Configurazione ANPR aggiornata.")).toBeTruthy();
    await waitFor(() => expect(saveButton().textContent).toBe("Salva configurazione"));
  });
});

describe("AnprConfigPage job trigger and refresh", () => {
  test("triggers the job, shows the trigger result and then refreshes the status", async () => {
    const trigger = deferred<AnprJobTriggerResult>();
    mocks.triggerUtenzeAnprJob.mockReturnValue(trigger.promise);
    await renderLoaded();
    mocks.getUtenzeAnprJobStatus.mockResolvedValue(makeStatus({ message: "job running", subjects_processed: 3 }));

    fireEvent.click(triggerButton());

    expect(mocks.triggerUtenzeAnprJob).toHaveBeenCalledWith("token-1");
    expect(triggerButton().textContent).toBe("Avvio in corso...");
    expect(triggerButton().disabled).toBe(true);
    expect(screen.getByRole("button", { name: "Aggiorna" }).hasAttribute("disabled")).toBe(true);

    await act(async () => {
      trigger.resolve(makeStatus({ message: "job started", subjects_processed: 0 }));
    });

    expect(await screen.findByText("Job ANPR avviato.")).toBeTruthy();
    expect(await screen.findByText("job running")).toBeTruthy();
    expect(metricValue("Soggetti verificati")).toBe("3");
    expect(mocks.getUtenzeAnprJobStatus).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(triggerButton().textContent).toBe("Esegui ora"));
  });

  test.each([
    [new Error("trigger refused"), "trigger refused"],
    ["nope", "Impossibile avviare il job ANPR"],
  ])("shows the trigger error %#", async (failure, message) => {
    mocks.triggerUtenzeAnprJob.mockRejectedValue(failure);
    await renderLoaded();

    fireEvent.click(triggerButton());

    expect(await screen.findByText(message)).toBeTruthy();
    expect(screen.queryByText("Job ANPR avviato.")).toBeNull();
    expect(mocks.getUtenzeAnprJobStatus).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(triggerButton().textContent).toBe("Esegui ora"));
  });

  test("reports the refresh failure that follows a successful trigger", async () => {
    mocks.triggerUtenzeAnprJob.mockResolvedValue(makeStatus({ message: "job started" }));
    await renderLoaded();
    mocks.getUtenzeAnprJobStatus.mockRejectedValue(new Error("status down"));

    fireEvent.click(triggerButton());

    expect(await screen.findByText("status down")).toBeTruthy();
    expect(screen.getByText("Job ANPR avviato.")).toBeTruthy();
    expect(screen.getByText("job started")).toBeTruthy();
    await waitFor(() => expect(triggerButton().textContent).toBe("Esegui ora"));
  });

  test("the Aggiorna button reloads the job status", async () => {
    await renderLoaded();
    mocks.getUtenzeAnprJobStatus.mockResolvedValue(makeStatus({ message: "job refreshed", calls_used: 99 }));

    fireEvent.click(screen.getByRole("button", { name: "Aggiorna" }));

    expect(await screen.findByText("job refreshed")).toBeTruthy();
    expect(metricValue("Chiamate usate")).toBe("99");
    expect(mocks.getUtenzeAnprJobStatus).toHaveBeenLastCalledWith("token-1");
  });
});

describe("AnprConfigPage polling and recorded run", () => {
  test("polls the job status every 30 seconds, keeps the last status on failure and stops on unmount", async () => {
    const setIntervalSpy = vi.spyOn(window, "setInterval");
    const clearIntervalSpy = vi.spyOn(window, "clearInterval");
    const view = await renderLoaded();
    const poll = capturePollingCallback(setIntervalSpy);

    mocks.getUtenzeAnprJobStatus.mockResolvedValueOnce(makeStatus({ message: "job polled", errors: 4 }));
    await act(async () => {
      poll();
    });
    expect(await screen.findByText("job polled")).toBeTruthy();
    expect(metricValue("Errori")).toBe("4");

    mocks.getUtenzeAnprJobStatus.mockRejectedValueOnce(new Error("poll down"));
    await act(async () => {
      poll();
    });
    await waitFor(() => expect(mocks.getUtenzeAnprJobStatus).toHaveBeenCalledTimes(3));
    expect(screen.getByText("job polled")).toBeTruthy();
    expect(screen.queryByText("poll down")).toBeNull();

    const intervalId = setIntervalSpy.mock.results[setIntervalSpy.mock.calls.findIndex((args) => args[1] === POLLING_INTERVAL_MS)]
      .value as number;
    view.unmount();
    expect(clearIntervalSpy).toHaveBeenCalledWith(intervalId);
  });

  test.each([
    ["the idle placeholder", IDLE_STATUS, false],
    ["a non idle message", { ...IDLE_STATUS, message: "job completed" }, true],
    ["processed subjects", { ...IDLE_STATUS, subjects_processed: 1 }, true],
    ["deceased found", { ...IDLE_STATUS, deceased_found: 1 }, true],
    ["errors", { ...IDLE_STATUS, errors: 1 }, true],
    ["calls used", { ...IDLE_STATUS, calls_used: 1 }, true],
  ])("last run with %s shows recorded=%s", async (_label, status, recorded) => {
    mocks.getUtenzeAnprJobStatus.mockResolvedValue(status);

    await renderLoaded();

    expect(screen.getByText(status.message)).toBeTruthy();
    if (recorded) {
      expect(screen.getByText(formatDateTime(status.started_at))).toBeTruthy();
      expect(screen.queryByText("Nessuna esecuzione registrata")).toBeNull();
    } else {
      expect(screen.getByText("Nessuna esecuzione registrata")).toBeTruthy();
    }
  });
});
