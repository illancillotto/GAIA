import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { WikiConversationsAnalyticsPage } from "@/features/wiki/WikiConversationsAnalyticsPage";

const mocks = vi.hoisted(() => ({
  getStoredAccessToken: vi.fn(),
  getWikiConversationMetricsSummary: vi.fn(),
  getWikiConversationMetricsSeries: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getStoredAccessToken: mocks.getStoredAccessToken,
}));

vi.mock("@/lib/api", () => ({
  getWikiConversationMetricsSummary: mocks.getWikiConversationMetricsSummary,
  getWikiConversationMetricsSeries: mocks.getWikiConversationMetricsSeries,
}));

describe("WikiConversationsAnalyticsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getStoredAccessToken.mockReturnValue("token");
    mocks.getWikiConversationMetricsSummary.mockResolvedValue({
      total_threads: 12,
      created_count: 4,
      closed_count: 2,
      open_count: 5,
      in_review_count: 3,
      waiting_user_count: 1,
      resolved_count: 3,
      high_priority_count: 2,
      needs_review_count: 4,
      review_entered_count: 2,
      reassigned_count: 1,
      reopened_count: 1,
      avg_time_to_review_hours: 6,
      avg_time_to_resolve_hours: 12,
      avg_open_to_review_hours: 4,
      avg_review_to_resolve_hours: 8,
      avg_waiting_user_hours: 3,
      data_complete_from: "2026-05-01",
      last_backfill_at: "2026-05-29T07:00:00Z",
      top_statuses: [{ key: "open", count: 5 }],
      top_priorities: [{ key: "high", count: 2 }],
      top_owners: [{ key: "admin", count: 3 }],
      top_review_reasons: [{ key: "denied_present", count: 2 }],
      top_event_types: [{ key: "status_changed", count: 4 }],
    });
    mocks.getWikiConversationMetricsSeries.mockResolvedValue({
      dimension_type: "global",
      dimension_key: null,
      days: 30,
      granularity: "day",
      items: [
        {
          metric_date: "2026-05-28",
          period_label: "2026-05-28",
          created_count: 2,
          closed_count: 1,
          open_count: 4,
          in_review_count: 2,
          waiting_user_count: 1,
          resolved_count: 2,
          high_priority_count: 1,
          needs_review_count: 3,
          denied_threads_count: 1,
          fallback_threads_count: 1,
          no_match_threads_count: 0,
          review_entered_count: 1,
          reassigned_count: 0,
          reopened_count: 0,
          avg_time_to_review_hours: 5,
          avg_time_to_resolve_hours: 10,
          avg_open_to_review_hours: 4,
          avg_review_to_resolve_hours: 7,
          avg_waiting_user_hours: 2,
        },
      ],
    });
  });

  test("renders conversation analytics KPIs and trends", async () => {
    render(<WikiConversationsAnalyticsPage />);

    await waitFor(() => {
      expect(screen.getByText("Trend backlog, priorità e tempi di presa in carico delle conversazioni Wiki.")).toBeInTheDocument();
      expect(screen.getByText("12")).toBeInTheDocument();
      expect(screen.getByText("Trend needs review")).toBeInTheDocument();
      expect(screen.getByText("Per review reason")).toBeInTheDocument();
      expect(screen.getAllByText("denied_present").length).toBeGreaterThan(0);
      expect(screen.getByText("Top eventi workflow")).toBeInTheDocument();
      expect(screen.getByText(/Dati completi da/)).toBeInTheDocument();
    });
  });

  test("renders every KPI value from the loaded summary", async () => {
    render(<WikiConversationsAnalyticsPage />);

    await waitFor(() => expect(screen.getByText("50%")).toBeInTheDocument());
    expect(mocks.getWikiConversationMetricsSummary).toHaveBeenCalledWith("token", { days: 30 });
    expect(mocks.getWikiConversationMetricsSeries).toHaveBeenCalledWith("token", {
      days: 30,
      dimensionType: "global",
      granularity: "day",
    });
    expect(screen.getByText("33%")).toBeInTheDocument();
    expect(screen.getByText("2 thread chiusi")).toBeInTheDocument();
    expect(screen.getByText("4 thread da leggere")).toBeInTheDocument();
    expect(screen.getByText("5 occorrenze")).toBeInTheDocument();
    expect(screen.getAllByText("6h")).toHaveLength(2);
    expect(screen.getByText("resolve medio 12h")).toBeInTheDocument();
    expect(screen.getByText("Resolve 12h")).toBeInTheDocument();
    expect(screen.getAllByText("4h")).toHaveLength(2);
    expect(screen.getAllByText("3h")).toHaveLength(2);
    expect(screen.getByText("8h")).toBeInTheDocument();
    expect(screen.getByText("Ultimo snapshot 2026-05-28")).toBeInTheDocument();
    expect(screen.getAllByText("Ultimi 30 giorni")).toHaveLength(5);
    expect(screen.getAllByText("Open").length).toBeGreaterThan(0);
    expect(screen.getByText("High")).toBeInTheDocument();
    expect(screen.getAllByText("admin")).toHaveLength(2);
    expect(screen.getByText("status changed")).toBeInTheDocument();
    expect(screen.getByText("2026-05-01")).toBeInTheDocument();
    expect(screen.getByText(/ultimo backfill/)).toBeInTheDocument();
  });

  test("humanizes every known status, priority, reason and event label", async () => {
    const keys = (values: string[]) => values.map((key, index) => ({ key, count: index + 1 }));
    mocks.getWikiConversationMetricsSummary.mockResolvedValue({
      ...(await mocks.getWikiConversationMetricsSummary()),
      top_statuses: keys(["n/d", "", "open", "in_review", "waiting_user", "resolved", "closed", "needs_review", "archived"]),
      top_priorities: keys(["n/d", "low", "medium", "high", "urgent", "critical"]),
      top_review_reasons: keys(["n/d", "no_match", "access_request", "action_request", "external_live", "custom_reason"]),
      top_event_types: keys(["n/d", "owner_reassigned_now"]),
    });
    render(<WikiConversationsAnalyticsPage />);

    await waitFor(() => expect(screen.getByText("owner reassigned now")).toBeInTheDocument());
    for (const label of [
      "In review", "Waiting user", "Resolved", "Closed", "Needs review", "archived",
      "Priorità non dichiarata", "Low", "Medium", "High", "Urgent", "critical",
      "No match", "Access request", "Action request", "External live", "custom_reason",
      "Evento non dichiarato",
    ]) {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    }
    expect(screen.getAllByText("Stato non dichiarato")).toHaveLength(3);
    expect(screen.getAllByText("Nessuna motivazione")).toHaveLength(2);
    expect(screen.getByText("1 occorrenze")).toBeInTheDocument();
  });

  test("falls back to neutral values for an empty summary and series", async () => {
    mocks.getWikiConversationMetricsSummary.mockResolvedValue({
      ...(await mocks.getWikiConversationMetricsSummary()),
      total_threads: 0,
      created_count: 0,
      data_complete_from: null,
      last_backfill_at: null,
      top_statuses: [],
      top_priorities: [],
      top_owners: [],
      top_review_reasons: [],
      top_event_types: [],
    });
    mocks.getWikiConversationMetricsSeries.mockResolvedValue({ items: [] });
    render(<WikiConversationsAnalyticsPage />);

    await waitFor(() => expect(screen.getByText("data non marcata")).toBeInTheDocument());
    expect(screen.getAllByText("0%")).toHaveLength(2);
    expect(screen.getByText("Stato non dichiarato")).toBeInTheDocument();
    expect(screen.getByText("0 occorrenze")).toBeInTheDocument();
    expect(screen.getByText("Nessun owner dominante")).toBeInTheDocument();
    expect(screen.getByText("Nessuna motivazione")).toBeInTheDocument();
    expect(screen.getByText("n/d")).toBeInTheDocument();
    expect(screen.getByText("Ultimo snapshot n/d")).toBeInTheDocument();
    expect(screen.queryByText(/ultimo backfill/)).not.toBeInTheDocument();
    expect(screen.queryByText("Trend creati")?.parentElement?.querySelectorAll("span")).toHaveLength(0);
  });

  test("renders zero defaults while the first load is pending", async () => {
    let resolveSummary: (value: unknown) => void = () => undefined;
    const loadedSummary = await mocks.getWikiConversationMetricsSummary();
    mocks.getWikiConversationMetricsSummary.mockReturnValue(new Promise((resolve) => { resolveSummary = resolve; }));
    render(<WikiConversationsAnalyticsPage />);

    expect(screen.getAllByText("0%")).toHaveLength(2);
    expect(screen.getByText("0 thread chiusi")).toBeInTheDocument();
    expect(screen.getByText("0 thread da leggere")).toBeInTheDocument();
    expect(screen.getByText("resolve medio 0h")).toBeInTheDocument();
    expect(screen.getByText("Resolve 0h")).toBeInTheDocument();
    expect(screen.getAllByText("0h")).toHaveLength(7);
    expect(screen.getAllByText("Ultimi 30 giorni")).toHaveLength(5);

    resolveSummary(loadedSummary);
    await waitFor(() => expect(screen.getByText("50%")).toBeInTheDocument());
  });

  test("reloads the metrics when the window changes from select and pills", async () => {
    render(<WikiConversationsAnalyticsPage />);
    await waitFor(() => expect(screen.getByText("50%")).toBeInTheDocument());

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "60" } });
    await waitFor(() => expect(mocks.getWikiConversationMetricsSummary).toHaveBeenLastCalledWith("token", { days: 60 }));
    await waitFor(() => expect(screen.getAllByText("Ultimi 60 giorni")).toHaveLength(5));

    fireEvent.click(screen.getByRole("button", { name: "14g" }));
    await waitFor(() => expect(mocks.getWikiConversationMetricsSeries).toHaveBeenLastCalledWith("token", {
      days: 14,
      dimensionType: "global",
      granularity: "day",
    }));
    await waitFor(() => expect(screen.getAllByText("Ultimi 14 giorni")).toHaveLength(5));
    expect(screen.getByRole("combobox")).toHaveValue("14");
    expect(mocks.getWikiConversationMetricsSummary).toHaveBeenCalledTimes(3);
  });

  test("shows the session empty state without a token", async () => {
    mocks.getStoredAccessToken.mockReturnValue(null);
    render(<WikiConversationsAnalyticsPage />);

    await waitFor(() => expect(screen.getByText("Analytics conversazioni non disponibili")).toBeInTheDocument());
    expect(screen.getByText("Sessione non disponibile.")).toBeInTheDocument();
    expect(mocks.getWikiConversationMetricsSummary).not.toHaveBeenCalled();
  });

  test("shows the error message when the load fails", async () => {
    mocks.getWikiConversationMetricsSeries.mockRejectedValue(new Error("Serie non disponibile"));
    render(<WikiConversationsAnalyticsPage />);

    await waitFor(() => expect(screen.getByText("Serie non disponibile")).toBeInTheDocument());
    expect(screen.getByText("Analytics conversazioni non disponibili")).toBeInTheDocument();
    expect(screen.queryByText("Conversation Analytics")).not.toBeInTheDocument();
  });

  test("uses the generic error for non-Error rejections", async () => {
    mocks.getWikiConversationMetricsSummary.mockRejectedValue("boom");
    render(<WikiConversationsAnalyticsPage />);

    await waitFor(() => expect(screen.getByText("Errore caricamento analytics conversazioni")).toBeInTheDocument());
    expect(screen.getByText("Analytics conversazioni non disponibili")).toBeInTheDocument();
  });

  test("keeps the loaded page and shows the inline error when the session expires on reload", async () => {
    render(<WikiConversationsAnalyticsPage />);
    await waitFor(() => expect(screen.getByText("50%")).toBeInTheDocument());

    mocks.getStoredAccessToken.mockReturnValue(null);
    fireEvent.click(screen.getByRole("button", { name: "90g" }));

    await waitFor(() => expect(screen.getByText("Sessione non disponibile.")).toBeInTheDocument());
    expect(screen.getByText("Sessione non disponibile.").tagName).toBe("ARTICLE");
    expect(screen.queryByText("Analytics conversazioni non disponibili")).not.toBeInTheDocument();
    expect(screen.getByText("50%")).toBeInTheDocument();
    expect(screen.getAllByText("Ultimi 90 giorni")).toHaveLength(5);
    expect(mocks.getWikiConversationMetricsSummary).toHaveBeenCalledTimes(1);
  });
});
