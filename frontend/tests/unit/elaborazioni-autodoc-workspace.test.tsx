import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { ElaborazioniAutodocWorkspace } from "@/components/elaborazioni/autodoc-workspace";
import type { VehicleAutodocSyncJob } from "@/features/operazioni/api/client";

const apiMocks = vi.hoisted(() => ({
  getVehicleAutodocSyncStatus: vi.fn(),
  queueVehicleAutodocSync: vi.fn(),
}));

vi.mock("@/features/operazioni/api/client", () => apiMocks);
vi.mock("@/components/app/protected-page", () => ({
  ProtectedPage: ({
    children,
    title,
    description,
    breadcrumb,
    requiredModule,
  }: {
    children: ReactNode;
    title: string;
    description: string;
    breadcrumb: string;
    requiredModule: string;
  }) => (
    <main data-testid="protected-page" data-breadcrumb={breadcrumb} data-module={requiredModule} data-description={description}>
      <h1>{title}</h1>
      {children}
    </main>
  ),
}));
vi.mock("@/components/elaborazioni/workspace-modal", () => ({
  ElaborazioneWorkspaceModal: ({
    description,
    href,
    onClose,
    open,
    title,
  }: {
    description: string;
    href: string;
    onClose: () => void;
    open: boolean;
    title: string;
  }) => (
    <section data-testid="vehicles-modal" data-open={String(open)} data-href={href} data-title={title} data-description={description}>
      <button onClick={onClose} type="button">
        Chiudi modale
      </button>
    </section>
  ),
}));

function job(overrides: Partial<VehicleAutodocSyncJob> = {}): VehicleAutodocSyncJob {
  return {
    job_id: "job-1",
    entity: "autodoc_custom",
    status: "completed",
    started_at: "2026-10-20T08:00:00Z",
    finished_at: "2026-10-20T09:00:00Z",
    records_synced: 12345,
    records_skipped: 5,
    records_errors: 0,
    error_detail: null,
    params_json: { force_refresh: false },
    ...overrides,
  };
}

function tile(label: string): HTMLElement {
  return screen.getByText(label).parentElement as HTMLElement;
}

beforeEach(() => {
  apiMocks.getVehicleAutodocSyncStatus.mockReset();
  apiMocks.queueVehicleAutodocSync.mockReset();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("ElaborazioniAutodocWorkspace", () => {
  test("embedded senza job mostra i default e non avvia il polling", async () => {
    apiMocks.getVehicleAutodocSyncStatus.mockResolvedValue(null);
    const setIntervalSpy = vi.spyOn(window, "setInterval");

    render(<ElaborazioniAutodocWorkspace embedded />);

    await waitFor(() => expect(apiMocks.getVehicleAutodocSyncStatus).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId("protected-page")).not.toBeInTheDocument();
    expect(screen.getByText("Sync massiva dei dettagli AUTODOC.")).toBeInTheDocument();
    expect(screen.getByText("AUTODOC mezzi")).toBeInTheDocument();
    expect(screen.getByText("Modalità supportata")).toBeInTheDocument();
    expect(screen.getByText("Nessun job")).toBeInTheDocument();
    expect(screen.getByText("Nessun job registrato")).toBeInTheDocument();
    expect(screen.getByText("Skippati —")).toBeInTheDocument();
    expect(screen.getByText("Job non concluso")).toBeInTheDocument();
    expect(tile("Sincronizzati")).toHaveTextContent("Sincronizzati—Skippati —");
    expect(tile("Errori")).toHaveTextContent("Errori—Job non concluso");
    expect(tile("Errori")).toHaveClass("border-white/70");
    expect(tile("Sincronizzati")).toHaveClass("border-emerald-200/70");
    expect(tile("Modalità")).toHaveTextContent("ModalitàSolo non sincronizzatiSolo mezzi con link AUTODOC salvato");
    expect(screen.getByText(/il backend restituisce il job aperto/)).toBeInTheDocument();
    expect(screen.getByText("Job id: nessun job")).toBeInTheDocument();
    expect(screen.getByText("Entity worker: autodoc_vehicle_details")).toBeInTheDocument();
    expect(screen.queryByText("Ultimo errore")).not.toBeInTheDocument();
    expect(setIntervalSpy.mock.calls.some(([, delay]) => delay === 5000)).toBe(false);
    setIntervalSpy.mockRestore();
  });

  test("standalone avvolge il contenuto nella pagina protetta catasto", async () => {
    apiMocks.getVehicleAutodocSyncStatus.mockResolvedValue(job());

    render(<ElaborazioniAutodocWorkspace />);

    const page = screen.getByTestId("protected-page");
    expect(page).toHaveAttribute("data-module", "catasto");
    expect(page).toHaveAttribute("data-breadcrumb", "Elaborazioni");
    expect(page).toHaveAttribute("data-description", "Workspace dedicato alla sync massiva AUTODOC dei mezzi con link già censito.");
    expect(screen.getByRole("heading", { name: "GAIA Elaborazioni" })).toBeInTheDocument();
    expect(await screen.findByText("Completato")).toBeInTheDocument();
    expect(tile("Sincronizzati")).toHaveTextContent("Sincronizzati12.345Skippati 5");
    expect(tile("Errori")).toHaveTextContent("Errori0Fine");
    expect(tile("Errori")).toHaveClass("border-white/70");
    expect(tile("Ultimo stato")).toHaveTextContent(/Avvio 20\/10\/26/);
    expect(tile("Errori")).toHaveTextContent(/Fine 20\/10\/26/);
    expect(screen.getByText("Job id: job-1")).toBeInTheDocument();
    expect(screen.getByText("Entity worker: autodoc_custom")).toBeInTheDocument();
  });

  test.each([
    ["queued", "In coda"],
    ["running", "In esecuzione"],
    ["completed", "Completato"],
    ["failed", "Fallito"],
    ["paused", "paused"],
  ])("traduce lo stato %s", async (status, label) => {
    apiMocks.getVehicleAutodocSyncStatus.mockResolvedValue(job({ status }));
    render(<ElaborazioniAutodocWorkspace embedded />);
    expect(await screen.findByText(label)).toBeInTheDocument();
  });

  test("job attivo con errori fa polling ogni 5 secondi e lo ferma allo smontaggio", async () => {
    vi.useFakeTimers();
    apiMocks.getVehicleAutodocSyncStatus.mockResolvedValue(
      job({ status: "running", records_errors: 3, finished_at: null, error_detail: "Timeout AUTODOC", params_json: { force_refresh: true } }),
    );
    const clearSpy = vi.spyOn(window, "clearInterval");

    const { unmount } = render(<ElaborazioniAutodocWorkspace embedded />);
    await act(async () => {
      await Promise.resolve();
    });

    expect(screen.getByText("In esecuzione")).toBeInTheDocument();
    expect(screen.getByText("Ultimo errore")).toBeInTheDocument();
    expect(screen.getByText("Timeout AUTODOC")).toBeInTheDocument();
    expect(screen.queryByText(/il backend restituisce il job aperto/)).not.toBeInTheDocument();
    expect(tile("Errori")).toHaveTextContent("Errori3Job non concluso");
    expect(tile("Errori")).toHaveClass("border-amber-200/80");
    expect(tile("Modalità")).toHaveTextContent("ModalitàRefresh URL salvati");
    expect(apiMocks.getVehicleAutodocSyncStatus).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(apiMocks.getVehicleAutodocSyncStatus).toHaveBeenCalledTimes(2);

    unmount();
    expect(clearSpy).toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(10000);
    expect(apiMocks.getVehicleAutodocSyncStatus).toHaveBeenCalledTimes(2);
    clearSpy.mockRestore();
  });

  test.each([
    [new Error("Backend giù"), "Backend giù"],
    ["boom", "Errore caricamento stato AUTODOC"],
  ])("mostra l'errore di caricamento %#", async (failure, message) => {
    apiMocks.getVehicleAutodocSyncStatus.mockRejectedValue(failure);
    render(<ElaborazioniAutodocWorkspace embedded />);
    expect(await screen.findByText("Errore monitor")).toBeInTheDocument();
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(screen.queryByText("Modalità supportata")).not.toBeInTheDocument();
  });

  test.each([
    ["Refresh URL salvati", "Avvio refresh...", true],
    ["Solo non sincronizzati", "Avvio sync...", false],
  ])("avvia la sync %s e poi ricarica lo stato", async (buttonLabel, busyLabel, forceRefresh) => {
    const calls: string[] = [];
    apiMocks.getVehicleAutodocSyncStatus
      .mockRejectedValueOnce(new Error("Prima lettura fallita"))
      .mockImplementation(async () => {
        calls.push("status");
        return job({ job_id: "job-2" });
      });
    let resolveQueue: (value: { job: VehicleAutodocSyncJob }) => void = () => undefined;
    apiMocks.queueVehicleAutodocSync.mockImplementation(
      (payload: unknown) =>
        new Promise((resolve) => {
          calls.push(`queue:${JSON.stringify(payload)}`);
          resolveQueue = resolve;
        }),
    );

    render(<ElaborazioniAutodocWorkspace embedded />);
    expect(await screen.findByText("Prima lettura fallita")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: buttonLabel }));

    expect(await screen.findByRole("button", { name: busyLabel })).toBeDisabled();
    for (const name of ["Refresh URL salvati", "Solo non sincronizzati", "Avvio refresh...", "Avvio sync..."]) {
      const other = screen.queryByRole("button", { name });
      if (other) expect(other).toBeDisabled();
    }
    expect(screen.getByRole("button", { name: "Apri parco mezzi" })).toBeEnabled();
    expect(apiMocks.queueVehicleAutodocSync).toHaveBeenCalledWith({ only_with_autodoc_url: true, force_refresh: forceRefresh });

    await act(async () => {
      resolveQueue({ job: job({ job_id: "job-queued", status: "completed" }) });
    });

    await waitFor(() => expect(screen.getByText("Job id: job-2")).toBeInTheDocument());
    expect(calls).toEqual([`queue:${JSON.stringify({ only_with_autodoc_url: true, force_refresh: forceRefresh })}`, "status"]);
    expect(screen.queryByText("Prima lettura fallita")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: buttonLabel })).toBeEnabled();
  });

  test.each([
    [new Error("Coda piena"), "Coda piena"],
    [42, "Errore avvio sync AUTODOC"],
  ])("mostra l'errore di avvio sync %# e riabilita i comandi", async (failure, message) => {
    apiMocks.getVehicleAutodocSyncStatus.mockResolvedValue(null);
    apiMocks.queueVehicleAutodocSync.mockRejectedValue(failure);

    render(<ElaborazioniAutodocWorkspace embedded />);
    await waitFor(() => expect(apiMocks.getVehicleAutodocSyncStatus).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "Solo non sincronizzati" }));

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByText("Errore monitor")).toBeInTheDocument();
    expect(apiMocks.getVehicleAutodocSyncStatus).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Solo non sincronizzati" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Refresh URL salvati" })).toBeEnabled();
  });

  test("apre e chiude il modale del parco mezzi", async () => {
    apiMocks.getVehicleAutodocSyncStatus.mockResolvedValue(null);
    render(<ElaborazioniAutodocWorkspace embedded />);
    await waitFor(() => expect(apiMocks.getVehicleAutodocSyncStatus).toHaveBeenCalledTimes(1));

    const modal = screen.getByTestId("vehicles-modal");
    expect(modal).toHaveAttribute("data-open", "false");
    expect(modal).toHaveAttribute("data-href", "/operazioni/mezzi");
    expect(modal).toHaveAttribute("data-title", "Parco mezzi");
    expect(modal).toHaveAttribute("data-description", "Apre il modulo Operazioni per consultare mezzi, schede e sync puntuali AUTODOC.");

    fireEvent.click(screen.getByRole("button", { name: "Apri parco mezzi" }));
    expect(screen.getByTestId("vehicles-modal")).toHaveAttribute("data-open", "true");

    fireEvent.click(screen.getByRole("button", { name: "Chiudi modale" }));
    expect(screen.getByTestId("vehicles-modal")).toHaveAttribute("data-open", "false");
  });
});
