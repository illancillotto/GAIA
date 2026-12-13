import type { ReactNode } from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ElaborazioniCapacitasWorkspace } from "@/components/elaborazioni/capacitas-workspace";

const mocks = vi.hoisted(() => ({
  token: vi.fn(),
  credentials: vi.fn(),
  terreni: vi.fn(),
  particelle: vi.fn(),
  history: vi.fn(),
  incass: vi.fn(),
  polling: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ getStoredAccessToken: mocks.token }));
vi.mock("@/hooks/use-polling", () => ({ usePolling: mocks.polling }));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/api")>(),
  listCapacitasCredentials: mocks.credentials,
  listCapacitasTerreniJobs: mocks.terreni,
  listCapacitasParticelleSyncJobs: mocks.particelle,
  listCapacitasAnagraficaHistoryJobs: mocks.history,
  listCapacitasInCassSyncJobs: mocks.incass,
}));
vi.mock("@/components/app/protected-page", () => ({
  ProtectedPage: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/elaborazioni/workspace-modal", () => ({
  ElaborazioneWorkspaceModal: () => null,
}));

function pollingOptions() {
  return mocks.polling.mock.calls.slice(-4).map((call) => call[1]);
}

describe("Capacitas workspace monitor characterization", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.token.mockReturnValue("gaia-token");
    mocks.credentials.mockResolvedValue([]);
    mocks.terreni.mockResolvedValue([]);
    mocks.particelle.mockResolvedValue([]);
    mocks.history.mockResolvedValue([]);
    mocks.incass.mockResolvedValue([]);
  });

  afterEach(cleanup);

  it("loads all four monitors independently of the selected section", async () => {
    render(<ElaborazioniCapacitasWorkspace embedded initialSection="anomalie" />);

    await waitFor(() => expect(mocks.incass).toHaveBeenCalledWith("gaia-token", { limit: 300 }));
    for (const loader of [mocks.credentials, mocks.terreni, mocks.particelle, mocks.history]) {
      expect(loader).toHaveBeenCalledExactlyOnceWith("gaia-token");
    }
    expect(screen.getByText("Nessuna anomalia in coda")).toBeInTheDocument();
    expect(pollingOptions()).toEqual([
      { enabled: false, intervalMs: 15000 },
      { enabled: false, intervalMs: 15000 },
      { enabled: false, intervalMs: 15000 },
      { enabled: false, intervalMs: 20000 },
    ]);
  });

  it("stops every monitor without an access token and never requests backend data", async () => {
    mocks.token.mockReturnValue(null);
    render(<ElaborazioniCapacitasWorkspace embedded />);

    await screen.findAllByText(/Sessione GAIA scaduta/);
    for (const loader of [mocks.credentials, mocks.terreni, mocks.particelle, mocks.history, mocks.incass]) {
      expect(loader).not.toHaveBeenCalled();
    }
    expect(pollingOptions().every((options) => options.enabled === false)).toBe(true);
  });

  it.each([
    [100, 20000],
    [101, 45000],
  ])("uses the existing inCass queue threshold for %i jobs", async (count, intervalMs) => {
    mocks.incass.mockResolvedValue(Array.from({ length: count }, (_, index) => ({
      id: index + 1,
      status: "pending",
    })));
    render(<ElaborazioniCapacitasWorkspace embedded initialSection="anomalie" />);

    await waitFor(() => expect(pollingOptions()[3]).toEqual({ enabled: true, intervalMs }));
    expect(pollingOptions().slice(0, 3).every((options) => options.enabled === false)).toBe(true);
  });

  it("tracks the initial section prop without reloading backend monitors", async () => {
    const { rerender } = render(<ElaborazioniCapacitasWorkspace embedded initialSection="particelle" />);
    await screen.findByText("Sincronizzazione progressiva particelle GAIA");

    rerender(<ElaborazioniCapacitasWorkspace embedded initialSection="anomalie" />);
    await screen.findByText("Nessuna anomalia in coda");
    expect(screen.queryByText("Sincronizzazione progressiva particelle GAIA")).not.toBeInTheDocument();
    for (const loader of [mocks.credentials, mocks.terreni, mocks.particelle, mocks.history, mocks.incass]) {
      expect(loader).toHaveBeenCalledTimes(1);
    }
  });
});
