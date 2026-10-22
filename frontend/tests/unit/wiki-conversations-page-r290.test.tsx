import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { WikiConversationsPage } from "@/features/wiki/WikiConversationsPage";
import type { WikiConversation, WikiConversationSummary, WikiConversationSummaryMetrics } from "@/features/wiki/types";
import type { CurrentUser, WikiToolAuditLog } from "@/types/api";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  getWikiConversationDetail: vi.fn(),
  getWikiConversationSummary: vi.fn(),
  getWikiConversations: vi.fn(),
  getWikiToolAuditLogs: vi.fn(),
  resolveWikiConversationContextLink: vi.fn(),
  updateWikiConversation: vi.fn(),
  getStoredAccessToken: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ getStoredAccessToken: mocks.getStoredAccessToken }));

vi.mock("@/lib/api", () => ({
  getCurrentUser: mocks.getCurrentUser,
  getWikiConversationDetail: mocks.getWikiConversationDetail,
  getWikiConversationSummary: mocks.getWikiConversationSummary,
  getWikiConversations: mocks.getWikiConversations,
  getWikiToolAuditLogs: mocks.getWikiToolAuditLogs,
  resolveWikiConversationContextLink: mocks.resolveWikiConversationContextLink,
  updateWikiConversation: mocks.updateWikiConversation,
}));

const USER = { id: 1, username: "admin" } as unknown as CurrentUser;

function makeItem(overrides: Partial<WikiConversationSummary> = {}): WikiConversationSummary {
  return {
    id: "c1",
    title: "Thread uno",
    created_by: "mario",
    context_article: null,
    status: "open",
    priority: "medium",
    assigned_to: null,
    review_reason: null,
    last_reviewed_at: null,
    last_mode: null,
    top_tool_name: null,
    top_module: null,
    top_intent: null,
    latest_entity_key: null,
    latest_context_article: null,
    denied_count: 0,
    fallback_count: 0,
    no_match_count: 0,
    needs_review: false,
    review_score: 0,
    last_event_type: null,
    last_owner_change_at: null,
    reopen_count: 0,
    created_at: "2026-06-10T10:00:00Z",
    updated_at: "2026-06-10T10:00:00Z",
    message_count: 1,
    ...overrides,
  };
}

function makeSummary(overrides: Partial<WikiConversationSummaryMetrics> = {}): WikiConversationSummaryMetrics {
  return {
    total: 1,
    open_count: 11,
    in_review_count: 12,
    waiting_user_count: 13,
    resolved_count: 14,
    needs_review_count: 15,
    high_priority_count: 16,
    unassigned_review_count: 17,
    open_denied_count: 18,
    open_fallback_count: 19,
    avg_time_to_review_hours: 3,
    avg_time_to_resolve_hours: 4,
    top_mode: "hybrid",
    top_tool: "catasto_lookup",
    top_review_reasons: [{ key: "denied_present", count: 2 }],
    backlog_by_status: [],
    backlog_by_priority: [],
    backlog_by_owner: [],
    aging_buckets: [],
    items_needing_review: [makeItem({ id: "r1", title: "Da rivedere uno", review_reason: "manual_flag", denied_count: 2 })],
    ...overrides,
  };
}

function makeDetail(overrides: Partial<WikiConversation> = {}): WikiConversation {
  const base: Partial<WikiConversationSummary> = makeItem();
  delete base.message_count;
  return { ...(base as Omit<WikiConversationSummary, "message_count">), messages: [], events: [], ...overrides };
}

function makeAudit(overrides: Partial<WikiToolAuditLog> = {}): WikiToolAuditLog {
  return {
    id: "a1",
    username: "admin",
    role: "admin",
    intent: "lookup",
    mode: "live_data",
    tool_name: "catasto_lookup",
    module_key: "catasto",
    conversation_id: "c1",
    question_hash: "h",
    question_preview: "Domanda audit",
    context_article: null,
    entity_key: null,
    entity_label: null,
    response_excerpt: null,
    fallback_reason: null,
    success: true,
    found: true,
    latency_ms: 10,
    docs_source_count: 0,
    evidence_count: 0,
    created_at: "2026-06-10T10:00:00Z",
    ...overrides,
  };
}

function cardTitles(): string[] {
  return screen.getAllByRole("button", { name: "Dettaglio" }).map(
    (button) => button.closest("article")?.querySelector("p.truncate")?.textContent ?? "",
  );
}

function cardFor(title: string): HTMLElement {
  return screen.getByText(title, { selector: "p.truncate" }).closest("article") as HTMLElement;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getStoredAccessToken.mockReturnValue("token");
  mocks.getCurrentUser.mockResolvedValue(USER);
  mocks.getWikiConversationSummary.mockResolvedValue(makeSummary());
  mocks.getWikiConversations.mockResolvedValue([makeItem()]);
  mocks.updateWikiConversation.mockResolvedValue(undefined);
  mocks.getWikiConversationDetail.mockResolvedValue(makeDetail());
  mocks.getWikiToolAuditLogs.mockResolvedValue({ items: [] });
  mocks.resolveWikiConversationContextLink.mockResolvedValue({ href: null, resolved: false, resolution_kind: "none" });
});

describe("WikiConversationsPage loading and errors", () => {
  test("shows the session error empty state when no token is stored", async () => {
    mocks.getStoredAccessToken.mockReturnValue(null);
    render(<WikiConversationsPage />);
    expect(await screen.findByText("Conversazioni Wiki non disponibili")).toBeInTheDocument();
    expect(screen.getByText("Sessione non disponibile.")).toBeInTheDocument();
    expect(mocks.getWikiConversations).not.toHaveBeenCalled();
  });

  test("uses the fallback message for non-Error load failures", async () => {
    mocks.getWikiConversations.mockRejectedValue("boom");
    render(<WikiConversationsPage />);
    expect(await screen.findByText("Errore caricamento conversazioni Wiki")).toBeInTheDocument();
  });

  test("renders loading placeholders and summary fallbacks before data arrives", async () => {
    let resolveSummary: (value: WikiConversationSummaryMetrics) => void = () => undefined;
    mocks.getWikiConversationSummary.mockReturnValue(new Promise((resolve) => { resolveSummary = resolve; }));
    render(<WikiConversationsPage />);
    expect(screen.getByText("Caricamento conversazioni...")).toBeInTheDocument();
    expect(screen.getByText("Non assegnate: 0")).toBeInTheDocument();
    expect(screen.getByText("Open con denied o fallback: 0 / 0")).toBeInTheDocument();
    expect(screen.getByText("Tempo medio prima review: 0h")).toBeInTheDocument();
    expect(screen.getByText("Top tool: n/d · Top mode: n/d")).toBeInTheDocument();
    expect(screen.getByText("Top review reason: n/d")).toBeInTheDocument();
    expect(screen.getByText("Seleziona un thread per vedere metadata completi, contatori review e shortcut amministrativi.")).toBeInTheDocument();
    await act(async () => {
      resolveSummary(makeSummary({ top_review_reasons: [], top_tool: null, top_mode: null }));
    });
    expect(await screen.findByText("Non assegnate: 17")).toBeInTheDocument();
    expect(screen.getByText("Top review reason: n/d")).toBeInTheDocument();
  });

  test("ignores late load failures after unmount", async () => {
    let rejectList: (reason: unknown) => void = () => undefined;
    mocks.getWikiConversations.mockReturnValue(new Promise((_resolve, reject) => { rejectList = reject; }));
    const { unmount } = render(<WikiConversationsPage />);
    unmount();
    await act(async () => {
      rejectList(new Error("tardi"));
    });
    expect(screen.queryByText("tardi")).not.toBeInTheDocument();
  });

  test("shows the empty filter message when the list is empty", async () => {
    mocks.getWikiConversations.mockResolvedValue([]);
    render(<WikiConversationsPage />);
    expect(await screen.findByText("Nessuna conversazione corrisponde al filtro corrente.")).toBeInTheDocument();
    expect(screen.getByText("Open con denied o fallback: 18 / 19")).toBeInTheDocument();
    expect(screen.getByText("Top tool: catasto_lookup · Top mode: hybrid")).toBeInTheDocument();
    expect(screen.getByText("Top review reason: denied_present")).toBeInTheDocument();
    expect(screen.getByText("Da rivedere uno")).toHaveAttribute("href", "/wiki?conversation=r1");
    expect(screen.getByText("Manual flag · denied 2 · fallback 0 · no match 0")).toBeInTheDocument();
  });
});

describe("WikiConversationsPage filters", () => {
  test("sends default filters and maps every filter control to the API params", async () => {
    render(<WikiConversationsPage />);
    await screen.findByText("Thread uno");
    expect(mocks.getWikiConversations).toHaveBeenLastCalledWith("token", {
      limit: 100,
      search: null,
      status: null,
      priority: null,
      assignedTo: null,
      reviewReason: null,
      needsReview: null,
    });

    fireEvent.change(screen.getByPlaceholderText("titolo, articolo, testo..."), { target: { value: "  irrigazione " } });
    fireEvent.change(screen.getByPlaceholderText("username"), { target: { value: " rossi " } });
    const selects = screen.getAllByRole("combobox");
    fireEvent.change(selects[0], { target: { value: "in_review" } });
    fireEvent.change(selects[1], { target: { value: "high" } });
    fireEvent.change(selects[2], { target: { value: "needs_review" } });
    fireEvent.change(selects[3], { target: { value: "high_latency" } });
    await waitFor(() =>
      expect(mocks.getWikiConversations).toHaveBeenLastCalledWith("token", {
        limit: 100,
        search: "irrigazione",
        status: "in_review",
        priority: "high",
        assignedTo: "rossi",
        reviewReason: "high_latency",
        needsReview: true,
      }),
    );

    fireEvent.change(selects[2], { target: { value: "clean" } });
    await waitFor(() =>
      expect(mocks.getWikiConversations).toHaveBeenLastCalledWith("token", expect.objectContaining({ needsReview: false })),
    );
  });

  test("orders conversations according to the selected sort option", async () => {
    mocks.getWikiConversations.mockResolvedValue([
      makeItem({ id: "a", title: "A", updated_at: "2026-06-01T10:00:00Z", denied_count: 1, fallback_count: 3, review_score: 5 }),
      makeItem({ id: "b", title: "B", updated_at: "2026-06-03T10:00:00Z", denied_count: 1, fallback_count: 3, review_score: 9 }),
      makeItem({ id: "c", title: "C", updated_at: "2026-06-02T10:00:00Z", denied_count: 4, fallback_count: 0, review_score: 5 }),
    ]);
    render(<WikiConversationsPage />);
    await screen.findByText("A", { selector: "p.truncate" });
    const sortSelect = screen.getAllByRole("combobox")[4];

    expect(cardTitles()).toEqual(["B", "C", "A"]);
    fireEvent.change(sortSelect, { target: { value: "recent" } });
    expect(cardTitles()).toEqual(["B", "C", "A"]);
    fireEvent.change(sortSelect, { target: { value: "oldest" } });
    expect(cardTitles()).toEqual(["A", "C", "B"]);
    fireEvent.change(sortSelect, { target: { value: "denied" } });
    expect(cardTitles()).toEqual(["C", "B", "A"]);
    fireEvent.change(sortSelect, { target: { value: "fallback" } });
    expect(cardTitles()).toEqual(["B", "A", "C"]);
  });

  test("breaks urgent ties by most recent update", async () => {
    mocks.getWikiConversations.mockResolvedValue([
      makeItem({ id: "a", title: "Old", updated_at: "2026-06-01T10:00:00Z", review_score: 5 }),
      makeItem({ id: "b", title: "New", updated_at: "2026-06-05T10:00:00Z", review_score: 5 }),
    ]);
    render(<WikiConversationsPage />);
    await screen.findByText("Old", { selector: "p.truncate" });
    expect(cardTitles()).toEqual(["New", "Old"]);
  });
});

describe("WikiConversationsPage cards", () => {
  test("renders labels, hints and badges for every status, priority and reason", async () => {
    mocks.getWikiConversations.mockResolvedValue([
      makeItem({ id: "1", title: "T1", status: "resolved", priority: "high", review_reason: "denied_present", review_score: 9,
        context_article: "docs/catasto/particelle.md", assigned_to: "luigi", last_event_type: "flagged", top_tool_name: "tool_x",
        last_mode: "logic", top_module: "catasto", top_intent: "lookup", last_reviewed_at: "2026-06-11T10:00:00Z" }),
      makeItem({ id: "2", title: "T2", status: "in_review", priority: "low", review_reason: "fallback_heavy", review_score: 8 }),
      makeItem({ id: "3", title: "T3", status: "waiting_user", review_reason: "no_match_repeated", review_score: 7 }),
      makeItem({ id: "4", title: "T4", review_reason: "high_latency", review_score: 6 }),
      makeItem({ id: "5", title: "T5", review_reason: "manual_flag", review_score: 5 }),
    ]);
    render(<WikiConversationsPage />);
    await screen.findByText("T1", { selector: "p.truncate" });

    const first = within(cardFor("T1"));
    expect(first.getByText("resolved")).toHaveClass("bg-emerald-100");
    expect(first.getByText("high")).toHaveClass("bg-rose-100");
    expect(first.getByText("1 messaggi · particelle.md")).toBeInTheDocument();
    expect(first.getByText("Creato da mario · owner luigi")).toBeInTheDocument();
    expect(first.getByText("Review reason: Denied")).toBeInTheDocument();
    expect(first.getByText("Possibile blocco policy o permesso tool.")).toBeInTheDocument();
    expect(first.getByText("Ultimo evento flagged · riaperture 0")).toBeInTheDocument();
    expect(first.getByText("tool_x · logic")).toBeInTheDocument();
    expect(first.getByText("catasto · lookup")).toBeInTheDocument();
    expect(first.getByRole("button", { name: "Priorità media" })).toBeInTheDocument();
    expect(first.getByRole("button", { name: "Riapri" })).toBeInTheDocument();
    expect(first.queryByText(/last reviewed n\/d/)).not.toBeInTheDocument();

    const second = within(cardFor("T2"));
    expect(second.getByText("in_review")).toHaveClass("bg-amber-100");
    expect(second.getByText("low")).toHaveClass("bg-slate-100");
    expect(second.getByText("Review reason: Fallback heavy")).toBeInTheDocument();
    expect(second.getByText("Coverage tool insufficiente, forte dipendenza dai docs.")).toBeInTheDocument();

    const third = within(cardFor("T3"));
    expect(third.getByText("waiting_user")).toHaveClass("bg-sky-100");
    expect(third.getByText("medium")).toHaveClass("bg-gray-100");
    expect(third.getByText("Review reason: No match")).toBeInTheDocument();
    expect(third.getByText("Dato mancante o chiave entità non risolta.")).toBeInTheDocument();

    expect(within(cardFor("T4")).getByText("Review reason: High latency")).toBeInTheDocument();
    expect(within(cardFor("T4")).getByText("Tempo risposta sopra soglia.")).toBeInTheDocument();
    expect(within(cardFor("T5")).getByText("Review reason: Manual flag")).toBeInTheDocument();
    expect(within(cardFor("T5")).getByText("Flag manuale amministrativo.")).toBeInTheDocument();
  });

  test("renders fallbacks for a bare conversation", async () => {
    render(<WikiConversationsPage />);
    await screen.findByText("Thread uno", { selector: "p.truncate" });
    const card = within(cardFor("Thread uno"));
    expect(card.getByText("open")).toHaveClass("bg-[#fff6e8]");
    expect(card.getByText("1 messaggi")).toBeInTheDocument();
    expect(card.getByText("Creato da mario · owner non assegnato")).toBeInTheDocument();
    expect(card.getByText("Review reason: n/d")).toBeInTheDocument();
    expect(card.getByText("Nessun segnale review attivo.")).toBeInTheDocument();
    expect(card.getByText("Ultimo evento n/d · riaperture 0")).toBeInTheDocument();
    expect(card.getByText("Nessun tool")).toBeInTheDocument();
    expect(card.getByText("modulo n/d · intent n/d")).toBeInTheDocument();
    expect(card.getByText(/last reviewed n\/d/)).toBeInTheDocument();
    expect(card.getByRole("button", { name: "Priorità alta" })).toBeInTheDocument();
    expect(card.getByRole("button", { name: "Risolvi" })).toBeInTheDocument();
    expect(card.getByRole("button", { name: "Assegna a me" })).toBeInTheDocument();
  });

  test("hides the assign button when no current user is returned", async () => {
    mocks.getCurrentUser.mockResolvedValue(null);
    render(<WikiConversationsPage />);
    await screen.findByText("Thread uno", { selector: "p.truncate" });
    expect(screen.queryByRole("button", { name: "Assegna a me" })).not.toBeInTheDocument();
  });
});

describe("WikiConversationsPage quick actions", () => {
  test("patches with each quick action payload and refreshes", async () => {
    mocks.getWikiConversations.mockResolvedValue([makeItem({ priority: "high", status: "resolved" })]);
    render(<WikiConversationsPage />);
    await screen.findByText("Thread uno", { selector: "p.truncate" });

    const clicks: Array<[string, Record<string, string>]> = [
      ["Assegna a me", { assigned_to: "admin" }],
      ["Priorità media", { priority: "medium" }],
      ["Metti in review", { status: "in_review" }],
      ["Waiting user", { status: "waiting_user" }],
      ["Riapri", { status: "open" }],
    ];
    for (const [label, payload] of clicks) {
      const before = mocks.getWikiConversations.mock.calls.length;
      fireEvent.click(screen.getByRole("button", { name: label }));
      await waitFor(() => expect(mocks.updateWikiConversation).toHaveBeenLastCalledWith("token", "c1", payload));
      await waitFor(() => expect(mocks.getWikiConversations.mock.calls.length).toBe(before + 1));
    }
  });

  test("patches the opposite toggles for medium and open conversations", async () => {
    render(<WikiConversationsPage />);
    await screen.findByText("Thread uno", { selector: "p.truncate" });
    fireEvent.click(screen.getByRole("button", { name: "Priorità alta" }));
    await waitFor(() => expect(mocks.updateWikiConversation).toHaveBeenLastCalledWith("token", "c1", { priority: "high" }));
    fireEvent.click(screen.getByRole("button", { name: "Risolvi" }));
    await waitFor(() => expect(mocks.updateWikiConversation).toHaveBeenLastCalledWith("token", "c1", { status: "resolved" }));
  });

  test("shows the error banner when a quick action fails, keeping the list", async () => {
    mocks.updateWikiConversation.mockRejectedValueOnce(new Error("Patch rifiutata")).mockRejectedValueOnce("x");
    render(<WikiConversationsPage />);
    await screen.findByText("Thread uno", { selector: "p.truncate" });
    fireEvent.click(screen.getByRole("button", { name: "Metti in review" }));
    expect(await screen.findByText("Patch rifiutata")).toHaveClass("bg-rose-50");
    expect(screen.getByText("Thread uno", { selector: "p.truncate" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Waiting user" }));
    expect(await screen.findByText("Errore aggiornamento conversazione")).toBeInTheDocument();
  });

  test("reports a missing session during patch", async () => {
    render(<WikiConversationsPage />);
    await screen.findByText("Thread uno", { selector: "p.truncate" });
    mocks.getStoredAccessToken.mockReturnValue(null);
    fireEvent.click(screen.getByRole("button", { name: "Metti in review" }));
    expect(await screen.findByText("Sessione non disponibile.")).toBeInTheDocument();
    expect(mocks.updateWikiConversation).not.toHaveBeenCalled();
  });
});

describe("WikiConversationsPage detail panel", () => {
  test("renders a fully populated detail with resolved context link, events and audits", async () => {
    mocks.getWikiConversationDetail.mockResolvedValue(makeDetail({
      title: "Dettaglio pieno",
      assigned_to: "luigi",
      status: "in_review",
      priority: "high",
      review_reason: "denied_present",
      denied_count: 3,
      last_mode: "live_data",
      top_tool_name: "tool_y",
      top_module: "catasto",
      top_intent: "lookup",
      latest_entity_key: "catasto.particelle.42",
      latest_context_article: "docs/latest.md",
      context_article: "docs/base.md",
      last_event_type: "status_changed",
      last_owner_change_at: "2026-06-12T10:00:00Z",
      reopen_count: 2,
      messages: [{ id: "m1" } as WikiConversation["messages"][number]],
      events: [
        { id: "e1", event_type: "created", actor_username: "mario", created_at: "2026-06-10T10:00:00Z" },
        { id: "e2", event_type: "message_appended", created_at: "2026-06-10T10:00:00Z" },
        { id: "e3", event_type: "status_changed", from_status: "open", to_status: "in_review", payload: { reason: "check", n: 2 }, created_at: "2026-06-10T10:00:00Z" },
        { id: "e4", event_type: "priority_changed", to_status: "open", created_at: "2026-06-10T10:00:00Z" },
        { id: "e5", event_type: "assignment_changed", from_status: "resolved", created_at: "2026-06-10T10:00:00Z" },
        { id: "e6", event_type: "flagged", created_at: "2026-06-10T10:00:00Z" },
        { id: "e7", event_type: "custom_event", created_at: "2026-06-10T10:00:00Z" },
      ],
    }));
    mocks.getWikiToolAuditLogs.mockResolvedValue({
      items: [
        makeAudit({ id: "a1" }),
        makeAudit({ id: "a2", tool_name: "tool_z", mode: "docs_only", success: false, found: false, fallback_reason: "timeout", question_preview: "Seconda" }),
      ],
    });
    mocks.resolveWikiConversationContextLink.mockResolvedValue({ href: "/catasto/particelle/resolved", resolved: true, resolution_kind: "entity" });
    render(<WikiConversationsPage />);
    await screen.findByText("Thread uno", { selector: "p.truncate" });
    fireEvent.click(screen.getByRole("button", { name: "Dettaglio" }));

    const aside = within(await screen.findByRole("complementary"));
    expect(await aside.findByText("Dettaglio pieno")).toBeInTheDocument();
    expect(mocks.getWikiToolAuditLogs).toHaveBeenCalledWith("token", { conversationId: "c1", page: 1, pageSize: 2 });
    expect(mocks.resolveWikiConversationContextLink).toHaveBeenCalledWith("token", { entityKey: "catasto.particelle.42", moduleKey: "catasto" });
    expect(aside.getByText("mario · luigi")).toBeInTheDocument();
    expect(aside.getByText("Denied", { selector: "span" })).toBeInTheDocument();
    expect(aside.getByText("docs/latest.md")).toBeInTheDocument();
    expect(aside.getByText("Messaggi: 1")).toBeInTheDocument();
    expect(aside.getByRole("link", { name: "Apri conversazione" })).toHaveAttribute("href", "/wiki?conversation=c1");
    expect(aside.getByRole("link", { name: "Apri audit correlato" })).toHaveAttribute("href", "/wiki/audit?conversation_id=c1");
    expect(aside.getByRole("link", { name: "Apri record modulo" })).toHaveAttribute("href", "/catasto/particelle/resolved");
    for (const label of ["Thread creato", "Nuovo messaggio", "Cambio stato", "Cambio priorita", "Cambio owner", "Flag review", "custom_event"]) {
      expect(aside.getByText(label)).toBeInTheDocument();
    }
    expect(aside.getAllByText(/^system · /)).toHaveLength(6);
    expect(aside.getByText("open → in_review")).toBeInTheDocument();
    expect(aside.getByText("n/d → open")).toBeInTheDocument();
    expect(aside.getByText("resolved → n/d")).toBeInTheDocument();
    expect(aside.getByText("reason: check · n: 2")).toBeInTheDocument();
    expect(aside.getByText("catasto_lookup · live_data")).toBeInTheDocument();
    expect(aside.getByText("ok · no fallback · found")).toBeInTheDocument();
    expect(aside.getByText("tool_z · docs_only")).toBeInTheDocument();
    expect(aside.getByText("denied · timeout · no match")).toBeInTheDocument();
  });

  test("falls back to the built context href and generic labels for a bare detail", async () => {
    mocks.getWikiConversationDetail.mockResolvedValue(makeDetail({ title: "Dettaglio base", top_module: "catasto", context_article: "docs/base.md" }));
    mocks.resolveWikiConversationContextLink.mockResolvedValue({ href: null, resolved: false, resolution_kind: "none" });
    render(<WikiConversationsPage />);
    await screen.findByText("Thread uno", { selector: "p.truncate" });
    fireEvent.click(screen.getByRole("button", { name: "Dettaglio" }));

    const aside = within(await screen.findByRole("complementary"));
    expect(await aside.findByText("Dettaglio base")).toBeInTheDocument();
    expect(aside.getByText("mario · non assegnato")).toBeInTheDocument();
    expect(aside.getByText("docs/base.md")).toBeInTheDocument();
    expect(aside.getByRole("link", { name: "Apri contesto modulo" })).toHaveAttribute("href", "/catasto");
    expect(aside.getByText("Nessun evento registrato per questo thread.")).toBeInTheDocument();
    expect(aside.getByText("Nessun audit recente per questo thread.")).toBeInTheDocument();
    expect(aside.getAllByText("n/d", { selector: "span" }).length).toBeGreaterThanOrEqual(7);
  });

  test("omits the context link when nothing resolves and no context article exists", async () => {
    mocks.getWikiConversationDetail.mockResolvedValue(makeDetail({ title: "Senza contesto" }));
    mocks.resolveWikiConversationContextLink.mockResolvedValue(null);
    render(<WikiConversationsPage />);
    await screen.findByText("Thread uno", { selector: "p.truncate" });
    fireEvent.click(screen.getByRole("button", { name: "Dettaglio" }));

    const aside = within(await screen.findByRole("complementary"));
    expect(await aside.findByText("Senza contesto")).toBeInTheDocument();
    expect(aside.queryByRole("link", { name: /Apri (record|contesto) modulo/ })).not.toBeInTheDocument();
    expect(aside.getByText((_content, node) => node?.textContent === "Contesto: n/d")).toBeInTheDocument();
  });

  test("reports detail errors: missing session, failing API and missing session in the detail fetch", async () => {
    render(<WikiConversationsPage />);
    await screen.findByText("Thread uno", { selector: "p.truncate" });

    mocks.getStoredAccessToken.mockReturnValueOnce(null);
    fireEvent.click(screen.getByRole("button", { name: "Dettaglio" }));
    expect(await screen.findByText("Sessione non disponibile.")).toBeInTheDocument();
    expect(mocks.getWikiConversationDetail).not.toHaveBeenCalled();

    mocks.getWikiConversationDetail.mockRejectedValueOnce("x");
    fireEvent.click(screen.getByRole("button", { name: "Dettaglio" }));
    expect(await screen.findByText("Errore caricamento dettaglio conversazione")).toBeInTheDocument();

    mocks.getStoredAccessToken.mockReturnValueOnce("token").mockReturnValueOnce(null);
    fireEvent.click(screen.getByRole("button", { name: "Dettaglio" }));
    expect(await screen.findByText("Sessione non disponibile.")).toBeInTheDocument();
    expect(mocks.getWikiConversationDetail).toHaveBeenCalledTimes(1);
  });
});
