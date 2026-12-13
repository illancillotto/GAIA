import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { WikiConversationGovernanceSettingsPage } from "@/features/wiki/WikiConversationGovernanceSettingsPage";

const mocks = vi.hoisted(() => ({
  clearWikiConversationMetricsBackfillJobHistory: vi.fn(),
  enqueueWikiConversationMetricsBackfill: vi.fn(),
  getLatestWikiConversationMetricsBackfillJob: vi.fn(),
  getWikiConversationMetricsBackfillJobChainDetail: vi.fn(),
  getWikiConversationMetricsBackfillJobChainSummary: vi.fn(),
  getStoredAccessToken: vi.fn(),
  getWikiConversationGovernanceConfig: vi.fn(),
  listWikiConversationMetricsBackfillJobChains: vi.fn(),
  retryWikiConversationMetricsBackfillJob: vi.fn(),
  updateWikiConversationGovernanceConfig: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getStoredAccessToken: mocks.getStoredAccessToken,
}));

vi.mock("@/lib/api", () => ({
  clearWikiConversationMetricsBackfillJobHistory: mocks.clearWikiConversationMetricsBackfillJobHistory,
  enqueueWikiConversationMetricsBackfill: mocks.enqueueWikiConversationMetricsBackfill,
  getLatestWikiConversationMetricsBackfillJob: mocks.getLatestWikiConversationMetricsBackfillJob,
  getWikiConversationMetricsBackfillJobChainDetail: mocks.getWikiConversationMetricsBackfillJobChainDetail,
  getWikiConversationMetricsBackfillJobChainSummary: mocks.getWikiConversationMetricsBackfillJobChainSummary,
  getWikiConversationGovernanceConfig: mocks.getWikiConversationGovernanceConfig,
  listWikiConversationMetricsBackfillJobChains: mocks.listWikiConversationMetricsBackfillJobChains,
  retryWikiConversationMetricsBackfillJob: mocks.retryWikiConversationMetricsBackfillJob,
  updateWikiConversationGovernanceConfig: mocks.updateWikiConversationGovernanceConfig,
}));

type JobOverrides = Record<string, unknown>;

function makeJob(overrides: JobOverrides = {}) {
  return {
    id: "job-1",
    parent_job_id: null,
    retry_count: 0,
    status: "failed",
    requested_by: "admin",
    start_date: "2026-05-01",
    end_date: "2026-05-03",
    data_complete_from: "2026-05-01",
    progress_total_days: 3,
    progress_completed_days: 1,
    progress_percent: 33,
    progress_message: "Backfill fallito.",
    error_detail: "boom",
    created_at: "2026-05-29T07:00:00Z",
    started_at: "2026-05-29T07:01:00Z",
    finished_at: "2026-05-29T07:10:00Z",
    queue_position: null,
    is_latest_attempt: true,
    ...overrides,
  };
}

function makeChain(rootJobId: string, latestJob: ReturnType<typeof makeJob>) {
  return {
    root_job_id: rootJobId,
    chain_status: latestJob.status,
    retry_count_total: latestJob.retry_count,
    has_active_retry: false,
    oldest_created_at: "2026-05-29T07:00:00Z",
    latest_job: latestJob,
    items: [latestJob],
  };
}

function makeSummary(overrides: Record<string, unknown> = {}) {
  return {
    total_chains: 1,
    failed_chains: 1,
    chains_with_active_retry: 0,
    completed_chains: 0,
    avg_retries_per_chain: 0,
    oldest_active_chain_created_at: null,
    ...overrides,
  };
}

const baseConfig = {
  fallback_heavy_threshold: 2,
  no_match_repeated_threshold: 2,
  high_latency_ms_threshold: 1000,
  data_complete_from: "2026-05-01",
  last_backfill_at: "2026-05-29T07:00:00Z",
  updated_by: "config-owner",
  updated_at: "2026-05-29T07:00:00Z",
};

async function renderLoaded() {
  render(<WikiConversationGovernanceSettingsPage />);
  // Config and chain list load independently: wait for both before interacting.
  await screen.findByText("config-owner");
  await screen.findByText("Chain 1 tentativi");
}

async function openFailedDetail() {
  fireEvent.click(screen.getByRole("button", { name: "Apri dettaglio" }));
  await screen.findByRole("button", { name: "Riprova ultimo tentativo" });
}

describe("WikiConversationGovernanceSettingsPage characterization (R293)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.getStoredAccessToken.mockReturnValue("token");
    mocks.getWikiConversationGovernanceConfig.mockResolvedValue(baseConfig);
    mocks.getLatestWikiConversationMetricsBackfillJob.mockResolvedValue(makeJob({ status: "completed", error_detail: null }));
    mocks.getWikiConversationMetricsBackfillJobChainSummary.mockResolvedValue(makeSummary());
    mocks.listWikiConversationMetricsBackfillJobChains.mockResolvedValue({ items: [makeChain("job-1", makeJob())] });
    mocks.getWikiConversationMetricsBackfillJobChainDetail.mockResolvedValue(makeChain("job-1", makeJob()));
    mocks.updateWikiConversationGovernanceConfig.mockResolvedValue(baseConfig);
    mocks.enqueueWikiConversationMetricsBackfill.mockResolvedValue(makeJob({ id: "job-2", status: "completed" }));
    mocks.retryWikiConversationMetricsBackfillJob.mockResolvedValue(makeJob({ id: "job-3", status: "completed" }));
    mocks.clearWikiConversationMetricsBackfillJobHistory.mockResolvedValue({ deleted_count: 1 });
  });

  test("shows the session empty state when no token is available at load", async () => {
    mocks.getStoredAccessToken.mockReturnValue(null);
    render(<WikiConversationGovernanceSettingsPage />);

    expect(await screen.findByText("Configurazione governance non disponibile")).toBeInTheDocument();
    expect(screen.getByText("Sessione non disponibile.")).toBeInTheDocument();
    expect(mocks.getWikiConversationGovernanceConfig).not.toHaveBeenCalled();
  });

  test.each([
    [new Error("load boom"), "load boom"],
    ["not an error", "Errore caricamento configurazione"],
  ])("shows the load error empty state (%s)", async (rejection, message) => {
    mocks.getWikiConversationGovernanceConfig.mockRejectedValue(rejection);
    render(<WikiConversationGovernanceSettingsPage />);

    expect(await screen.findByText("Configurazione governance non disponibile")).toBeInTheDocument();
    expect(screen.getByText(message)).toBeInTheDocument();
  });

  test("renders job, summary and detail optional fields", async () => {
    mocks.getWikiConversationGovernanceConfig.mockResolvedValue({ ...baseConfig, data_complete_from: null });
    mocks.getLatestWikiConversationMetricsBackfillJob.mockResolvedValue(
      makeJob({ status: "failed", progress_message: null, queue_position: 4, error_detail: "job err" }),
    );
    mocks.getWikiConversationMetricsBackfillJobChainSummary.mockResolvedValue(
      makeSummary({ oldest_active_chain_created_at: "2026-05-29T07:00:00Z" }),
    );
    const runningJob = makeJob({ status: "running", error_detail: null, progress_message: null });
    mocks.listWikiConversationMetricsBackfillJobChains.mockResolvedValue({ items: [makeChain("job-1", runningJob)] });
    mocks.getWikiConversationMetricsBackfillJobChainDetail.mockResolvedValue(makeChain("job-1", runningJob));
    await renderLoaded();

    expect(screen.getByText("non marcata")).toBeInTheDocument();
    expect(screen.getByText("Errore: job err")).toBeInTheDocument();
    expect(screen.getByText("4")).toBeInTheDocument();
    expect(screen.getByText("n/d", { selector: "span" })).toBeInTheDocument();
    const oldestCard = screen.getByText("Piu vecchia attiva").parentElement as HTMLElement;
    expect(oldestCard).not.toHaveTextContent("n/d");
    expect(screen.getAllByText("running", { selector: "span" })[0]).toHaveClass("bg-amber-100");

    fireEvent.click(screen.getByRole("button", { name: "Apri dettaglio" }));
    expect(await screen.findByText("Dettaglio chain job-1")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dettaglio aperto" })).toBeInTheDocument();
    expect(screen.getByText("Messaggio n/d")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Riprova ultimo tentativo" })).not.toBeInTheDocument();
  });

  test("forwards edited thresholds, dates and filters, and resets filters", async () => {
    await renderLoaded();

    const textboxes = screen.getAllByRole("textbox");
    fireEvent.change(textboxes[1], { target: { value: "5" } });
    fireEvent.change(textboxes[2], { target: { value: "1500" } });
    fireEvent.click(screen.getByRole("button", { name: "Salva soglie" }));
    await waitFor(() => {
      expect(mocks.updateWikiConversationGovernanceConfig).toHaveBeenCalledWith("token", {
        fallback_heavy_threshold: 2,
        no_match_repeated_threshold: 5,
        high_latency_ms_threshold: 1500,
      });
    });

    fireEvent.change(screen.getByLabelText("Start date"), { target: { value: "2026-04-01" } });
    fireEvent.change(screen.getByLabelText("End date"), { target: { value: "2026-04-02" } });
    fireEvent.change(screen.getByLabelText("Data complete from"), { target: { value: "2026-04-03" } });
    fireEvent.click(screen.getByRole("button", { name: "Accoda backfill" }));
    await waitFor(() => {
      expect(mocks.enqueueWikiConversationMetricsBackfill).toHaveBeenCalledWith("token", {
        start_date: "2026-04-01",
        end_date: "2026-04-02",
        data_complete_from: "2026-04-03",
      });
    });

    fireEvent.change(screen.getByPlaceholderText("admin"), { target: { value: "ops" } });
    await waitFor(() => {
      expect(mocks.listWikiConversationMetricsBackfillJobChains).toHaveBeenLastCalledWith(
        "token",
        6,
        expect.objectContaining({ requestedBy: "ops" }),
      );
    });

    fireEvent.click(screen.getByRole("button", { name: "Reset filtri" }));
    await waitFor(() => {
      expect(mocks.listWikiConversationMetricsBackfillJobChains).toHaveBeenLastCalledWith("token", 6, {
        latestStatus: undefined,
        requestedBy: undefined,
        hasActiveRetry: undefined,
        sortBy: "failed_first",
      });
    });
    expect(screen.getByPlaceholderText("admin")).toHaveValue("");
  });

  const handlerCases = [
    {
      name: "save",
      button: "Salva soglie",
      api: mocks.updateWikiConversationGovernanceConfig,
      fallback: "Errore salvataggio soglie",
      needsDetail: false,
    },
    {
      name: "backfill",
      button: "Accoda backfill",
      api: mocks.enqueueWikiConversationMetricsBackfill,
      fallback: "Errore backfill metriche",
      needsDetail: false,
    },
    {
      name: "clear",
      button: "Pulisci storico",
      api: mocks.clearWikiConversationMetricsBackfillJobHistory,
      fallback: "Errore pulizia storico",
      needsDetail: false,
    },
    {
      name: "select",
      button: "Apri dettaglio",
      api: mocks.getWikiConversationMetricsBackfillJobChainDetail,
      fallback: "Errore caricamento chain",
      needsDetail: false,
    },
    {
      name: "retry",
      button: "Riprova ultimo tentativo",
      api: mocks.retryWikiConversationMetricsBackfillJob,
      fallback: "Errore riaccodamento job",
      needsDetail: true,
    },
  ];

  describe.each(handlerCases)("$name handler", ({ button, api, fallback, needsDetail }) => {
    test.each([
      [new Error(`${button} boom`), `${button} boom`],
      ["not an error", fallback],
    ])("shows the inline error (%s)", async (rejection, message) => {
      await renderLoaded();
      if (needsDetail) {
        await openFailedDetail();
      }
      api.mockRejectedValue(rejection);

      fireEvent.click(screen.getByRole("button", { name: button }));

      const alert = await screen.findByText(message);
      expect(alert.tagName).toBe("ARTICLE");
      expect(screen.getByText("Impostazioni conversazioni Wiki")).toBeInTheDocument();
    });

    test("stops with the session error when the token is gone", async () => {
      await renderLoaded();
      if (needsDetail) {
        await openFailedDetail();
      }
      api.mockClear();
      mocks.getStoredAccessToken.mockReturnValue(null);

      fireEvent.click(screen.getByRole("button", { name: button }));

      expect(await screen.findByText("Sessione non disponibile.")).toBeInTheDocument();
      expect(api).not.toHaveBeenCalled();
    });
  });

  test("drops a selected chain that is no longer listed and describes empty lists", async () => {
    await renderLoaded();
    await openFailedDetail();
    const detailCalls = mocks.getWikiConversationMetricsBackfillJobChainDetail.mock.calls.length;

    mocks.listWikiConversationMetricsBackfillJobChains.mockResolvedValue({
      items: [makeChain("job-9", makeJob({ id: "job-9" }))],
    });
    fireEvent.click(screen.getByRole("button", { name: "Pulisci storico" }));
    await waitFor(() => {
      expect(screen.queryByText("Dettaglio chain job-1")).not.toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: "Apri dettaglio" })).toBeInTheDocument();
    expect(mocks.getWikiConversationMetricsBackfillJobChainDetail).toHaveBeenCalledTimes(detailCalls);

    mocks.listWikiConversationMetricsBackfillJobChains.mockResolvedValue({ items: [] });
    mocks.getWikiConversationMetricsBackfillJobChainSummary.mockResolvedValue(makeSummary({ total_chains: 0 }));
    fireEvent.change(screen.getAllByRole("combobox")[0], { target: { value: "pending" } });
    expect(await screen.findByText("Storico backfill vuoto o già pulito.")).toBeInTheDocument();
    expect(screen.getByText("Nessuna chain caricata")).toBeInTheDocument();

    mocks.getWikiConversationMetricsBackfillJobChainSummary.mockResolvedValue(makeSummary({ total_chains: 3 }));
    fireEvent.change(screen.getAllByRole("combobox")[0], { target: { value: "completed" } });
    expect(await screen.findByText("Nessun risultato per i filtri correnti.")).toBeInTheDocument();
  });

  test("polls while the job is active, ignoring transient polling errors", async () => {
    mocks.getLatestWikiConversationMetricsBackfillJob
      .mockResolvedValueOnce(makeJob({ status: "pending", error_detail: null }))
      .mockRejectedValueOnce(new Error("transient"))
      .mockResolvedValue(makeJob({ status: "completed", error_detail: null }));
    await renderLoaded();
    expect(screen.getAllByText("pending", { selector: "span" })[0]).toHaveClass("bg-sky-100");

    await waitFor(
      () => {
        expect(mocks.getLatestWikiConversationMetricsBackfillJob).toHaveBeenCalledTimes(3);
        expect(screen.getAllByText("completed", { selector: "span" })[0]).toHaveClass("bg-emerald-100");
      },
      { timeout: 5000 },
    );
    expect(screen.queryByText("transient")).not.toBeInTheDocument();
    expect(mocks.listWikiConversationMetricsBackfillJobChains.mock.calls.length).toBeGreaterThanOrEqual(2);
  }, 10000);

  test("does not poll when the token disappears after load", async () => {
    mocks.getStoredAccessToken.mockReturnValueOnce("token").mockReturnValue(null);
    mocks.getLatestWikiConversationMetricsBackfillJob.mockResolvedValue(makeJob({ status: "running", error_detail: null }));
    await renderLoaded();

    await new Promise((resolve) => setTimeout(resolve, 1700));
    expect(mocks.getStoredAccessToken).toHaveBeenCalledTimes(2);
    expect(mocks.getLatestWikiConversationMetricsBackfillJob).toHaveBeenCalledTimes(1);
  }, 10000);
});
