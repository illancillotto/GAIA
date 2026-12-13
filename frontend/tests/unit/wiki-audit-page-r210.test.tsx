import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { WikiAuditPage } from "@/features/wiki/WikiAuditPage";
import type { WikiToolAuditLog, WikiToolAuditSummary } from "@/types/api";

const mocks = vi.hoisted(() => ({
  exportWikiToolAuditLogs: vi.fn(),
  getStoredAccessToken: vi.fn(),
  resolveWikiConversationContextLink: vi.fn(),
  getWikiToolAuditLogs: vi.fn(),
  getWikiToolAuditSummary: vi.fn(),
  getWikiToolAuditLogDetail: vi.fn(),
  getWikiToolAuditRelatedLogs: vi.fn(),
  useSearchParams: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: mocks.useSearchParams,
}));

vi.mock("@/lib/auth", () => ({
  getStoredAccessToken: mocks.getStoredAccessToken,
}));

vi.mock("@/lib/api", () => ({
  exportWikiToolAuditLogs: mocks.exportWikiToolAuditLogs,
  resolveWikiConversationContextLink: mocks.resolveWikiConversationContextLink,
  getWikiToolAuditLogs: mocks.getWikiToolAuditLogs,
  getWikiToolAuditSummary: mocks.getWikiToolAuditSummary,
  getWikiToolAuditLogDetail: mocks.getWikiToolAuditLogDetail,
  getWikiToolAuditRelatedLogs: mocks.getWikiToolAuditRelatedLogs,
}));

function makeLog(overrides: Partial<WikiToolAuditLog> = {}): WikiToolAuditLog {
  return {
    id: "log-1",
    username: "mario",
    role: "operator",
    intent: "docs_only",
    mode: "docs_only",
    tool_name: "tool_alpha",
    module_key: "rete",
    conversation_id: null,
    question_hash: "hash-1",
    question_preview: "domanda alpha",
    context_article: null,
    entity_key: null,
    entity_label: null,
    response_excerpt: null,
    fallback_reason: null,
    success: true,
    found: true,
    latency_ms: 100,
    docs_source_count: 0,
    evidence_count: 0,
    created_at: "2026-05-28T10:00:00Z",
    ...overrides,
  };
}

function makeSummary(overrides: Partial<WikiToolAuditSummary> = {}): WikiToolAuditSummary {
  return {
    total: 4,
    success_count: 3,
    denied_count: 1,
    no_match_count: 2,
    docs_only_count: 5,
    live_count: 6,
    logic_count: 7,
    hybrid_count: 8,
    avg_latency_ms: 120,
    top_tools: [{ key: "summary_tool", count: 9 }],
    top_modules: [{ key: "summary_module", count: 8 }],
    top_intents: [{ key: "summary_intent", count: 7 }],
    top_denied_tools: [{ key: "summary_denied", count: 6 }],
    latency_by_mode: [{ mode: "summary_mode", avg_latency_ms: 1500 }],
    daily_counts: [{ day: "2026-05-27", total: 11, denied: 2 }],
    ...overrides,
  };
}

const PAGE_LOGS: WikiToolAuditLog[] = [
  makeLog({ id: "row-1", tool_name: "page_tool_a", module_key: "catasto", intent: "live_data", mode: "live_data", success: false, found: false, question_preview: "riga uno" }),
  makeLog({ id: "row-2", tool_name: "page_tool_a", module_key: "catasto", intent: "live_data", mode: "logic", question_preview: "riga due" }),
  makeLog({ id: "row-3", tool_name: "page_tool_b", module_key: null, intent: "logic", mode: "hybrid", question_preview: "riga tre" }),
];

function articleFor(title: string): HTMLElement {
  const article = screen
    .getAllByText(title)
    .map((element) => element.closest("article"))
    .find((element): element is HTMLElement => element !== null);
  if (!article) {
    throw new Error(`article ${title} not found`);
  }
  return article;
}

function rowTexts(title: string): string[] {
  return Array.from(articleFor(title).querySelectorAll("div.mt-3 > div")).map((row) => row.textContent ?? "");
}

function emptyText(title: string): string | null {
  return articleFor(title).querySelector("div.mt-3 > p")?.textContent ?? null;
}

async function renderLoaded() {
  render(<WikiAuditPage />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Aggiorna" })).not.toBeDisabled());
}

describe("WikiAuditPage characterization (R210)", () => {
  beforeEach(() => {
    mocks.useSearchParams.mockReturnValue(null);
    mocks.getStoredAccessToken.mockReturnValue("token");
    mocks.getWikiToolAuditLogs.mockResolvedValue({ items: PAGE_LOGS, total: 3, page: 1, page_size: 25 });
    mocks.getWikiToolAuditSummary.mockResolvedValue(makeSummary());
    mocks.getWikiToolAuditLogDetail.mockImplementation(async (_token: string, id: string) => ({
      item: PAGE_LOGS.find((log) => log.id === id) ?? makeLog({ id }),
    }));
    mocks.getWikiToolAuditRelatedLogs.mockResolvedValue({ items: [] });
    mocks.resolveWikiConversationContextLink.mockResolvedValue({ href: null, resolved: false, resolution_kind: "none" });
    mocks.exportWikiToolAuditLogs.mockResolvedValue(new Blob(["csv"]));
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  test("summary lists render server aggregates and ignore page stats", async () => {
    await renderLoaded();

    expect(rowTexts("Top tool")).toEqual(["summary_tool9"]);
    expect(rowTexts("Top moduli")).toEqual(["summary_module8"]);
    expect(rowTexts("Top intent")).toEqual(["summary_intent7"]);
    expect(rowTexts("Denied frequenti")).toEqual(["summary_denied6"]);
    expect(rowTexts("Latenza per mode")).toEqual(["summary_mode1.5 s"]);
    expect(rowTexts("Trend ultimi 7 giorni")).toEqual(["2026-05-27Tot 11 / Denied 2"]);
    expect(screen.getByText("Il tool più problematico è summary_denied con 6 denied.")).toBeInTheDocument();
    expect(screen.getByText("75%")).toBeInTheDocument();
    expect(screen.getByText("Pagina 1 di 1", { selector: "p.mt-1" })).toBeInTheDocument();
  });

  test("summary with empty aggregates shows the empty messages without page fallback", async () => {
    mocks.getWikiToolAuditSummary.mockResolvedValue(
      makeSummary({
        total: 0,
        top_tools: [],
        top_modules: [],
        top_intents: [],
        top_denied_tools: [],
        latency_by_mode: [],
        daily_counts: [],
      }),
    );
    await renderLoaded();

    expect(emptyText("Top tool")).toBe("Nessun dato nella pagina corrente.");
    expect(emptyText("Top moduli")).toBe("Nessun dato nella pagina corrente.");
    expect(emptyText("Top intent")).toBe("Nessun dato nel dataset filtrato.");
    expect(emptyText("Denied frequenti")).toBe("Nessun denied nel dataset filtrato.");
    expect(emptyText("Latenza per mode")).toBe("Nessuna aggregazione disponibile.");
    expect(emptyText("Trend ultimi 7 giorni")).toBe("Nessun trend disponibile.");
    expect(screen.getByText("Non ci sono denied nel dataset filtrato.")).toBeInTheDocument();
    expect(screen.getByText("0%")).toBeInTheDocument();
    // MetricCard top intent/tool keep the page-stats fallback when the summary array is empty.
    const topIntentCard = screen.getAllByText("Top intent").find((element) => element.closest(".metric-card"));
    expect(topIntentCard?.closest(".metric-card")?.textContent).toBe("Top intentlive_dataRicorrenze 2");
    const topToolCard = screen.getAllByText("Top tool").find((element) => element.closest(".metric-card"));
    expect(topToolCard?.closest(".metric-card")?.textContent).toBe("Top toolpage_tool_aRicorrenze 2");
  });

  test("missing summary falls back to page stats and hides server-only aggregates", async () => {
    mocks.getWikiToolAuditSummary.mockResolvedValue(null);
    await renderLoaded();

    expect(rowTexts("Top tool")).toEqual(["page_tool_a2", "page_tool_b1"]);
    expect(rowTexts("Top moduli")).toEqual(["catasto2", "n/d1"]);
    expect(rowTexts("Top intent")).toEqual(["live_data2", "logic1"]);
    expect(rowTexts("Denied frequenti")).toEqual(["page_tool_a1"]);
    expect(emptyText("Latenza per mode")).toBe("Nessuna aggregazione disponibile.");
    expect(emptyText("Trend ultimi 7 giorni")).toBe("Nessun trend disponibile.");
    expect(screen.getByText("Il tool più problematico è page_tool_a con 1 denied.")).toBeInTheDocument();
    expect(screen.getByText("Modulo dominante").nextElementSibling?.textContent).toBe("Catasto");
    expect(screen.getByText("Intent dominante").nextElementSibling?.textContent).toBe("Live data");
    expect(screen.getByText("Tool più usato").nextElementSibling?.textContent).toBe("page_tool_a");
    expect(screen.getByText("Denied più frequente").nextElementSibling?.textContent).toBe("page_tool_a");
  });

  test("initial render before data uses empty page stats", async () => {
    let resolveLogs: (value: unknown) => void = () => undefined;
    mocks.getWikiToolAuditLogs.mockReturnValue(new Promise((resolve) => { resolveLogs = resolve; }));
    render(<WikiAuditPage />);

    expect(emptyText("Top tool")).toBe("Nessun dato nella pagina corrente.");
    expect(emptyText("Denied frequenti")).toBe("Nessun denied nel dataset filtrato.");
    expect(screen.getByText("Denied più frequente").nextElementSibling?.textContent).toBe("nessuno");
    expect(screen.getByText("Intent dominante").nextElementSibling?.textContent).toBe("n/d");
    expect(screen.getByText("Modulo dominante").nextElementSibling?.textContent).toBe("Modulo non dichiarato");
    expect(screen.getByRole("button", { name: "Aggiorna" })).toBeDisabled();

    resolveLogs({ items: [], total: 0, page: 1, page_size: 25 });
    await waitFor(() => expect(screen.getByRole("button", { name: "Aggiorna" })).not.toBeDisabled());
  });

  test("missing session shows the empty state", async () => {
    mocks.getStoredAccessToken.mockReturnValue(null);
    render(<WikiAuditPage />);

    expect(await screen.findByText("Audit Wiki non disponibile")).toBeInTheDocument();
    expect(screen.getByText("Sessione non disponibile.")).toBeInTheDocument();
    expect(mocks.getWikiToolAuditLogs).not.toHaveBeenCalled();
  });

  test.each([
    [new Error("boom audit"), "boom audit"],
    ["plain failure", "Errore caricamento audit Wiki"],
  ])("load failure %# shows the empty state message", async (failure, message) => {
    mocks.getWikiToolAuditLogs.mockRejectedValue(failure);
    render(<WikiAuditPage />);

    expect(await screen.findByText("Audit Wiki non disponibile")).toBeInTheDocument();
    expect(screen.getByText(message)).toBeInTheDocument();
  });

  test("filters are forwarded to the API and listed as active chips", async () => {
    mocks.useSearchParams.mockReturnValue(new URLSearchParams("conversation_id= conv-9 "));
    await renderLoaded();

    expect(mocks.getWikiToolAuditLogs).toHaveBeenLastCalledWith("token", {
      page: 1,
      pageSize: 25,
      username: undefined,
      toolName: undefined,
      moduleKey: undefined,
      conversationId: "conv-9",
      intent: undefined,
      mode: undefined,
      success: null,
    });
    expect(screen.getByText("Filtro conversazione attivo")).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText("username esatto"), { target: { value: " mario " } });
    fireEvent.change(screen.getByPlaceholderText("find_nas_user"), { target: { value: "tool_alpha" } });
    fireEvent.change(screen.getByPlaceholderText("accessi"), { target: { value: "riordino" } });
    fireEvent.change(screen.getByDisplayValue("Tutti gli intent"), { target: { value: "live_data" } });
    fireEvent.change(screen.getByDisplayValue("Tutte le mode"), { target: { value: "logic" } });
    fireEvent.change(screen.getByDisplayValue("Tutti gli esiti"), { target: { value: "success" } });

    await waitFor(() =>
      expect(mocks.getWikiToolAuditSummary).toHaveBeenLastCalledWith("token", {
        username: "mario",
        toolName: "tool_alpha",
        moduleKey: "riordino",
        conversationId: "conv-9",
        intent: "live_data",
        mode: "logic",
        success: true,
      }),
    );
    const chips = Array.from(screen.getByText("Perimetro attivo").nextElementSibling?.children ?? []).map((chip) => chip.textContent);
    expect(chips).toEqual([
      "Utente: mario",
      "Tool: tool_alpha",
      "Modulo: Riordino",
      "Intent: Live data",
      "Mode: Logic",
      "Esito: Successo",
      "Filtro conversazione attivo",
    ]);

    fireEvent.click(screen.getByRole("button", { name: "Denied" }));
    fireEvent.click(screen.getByRole("button", { name: "Hybrid" }));
    await waitFor(() => expect(screen.getByText("Esito: Denied")).toBeInTheDocument());
    expect(screen.getByText("Mode: Hybrid")).toBeInTheDocument();
    expect(mocks.getWikiToolAuditSummary).toHaveBeenLastCalledWith("token", expect.objectContaining({ mode: "hybrid", success: false }));

    fireEvent.click(screen.getByRole("button", { name: "Tutti" }));
    fireEvent.click(screen.getByRole("button", { name: "Tutto" }));
    await waitFor(() => expect(screen.queryByText("Mode: Hybrid")).not.toBeInTheDocument());
  });

  test.each([
    ["n/d", "Modulo non dichiarato"],
    ["rete", "Rete"],
    ["accessi", "Accessi"],
    ["catasto", "Catasto"],
    ["operazioni", "Operazioni"],
    ["ruolo", "Ruolo"],
    ["wiki", "Wiki"],
    ["custom_module", "custom_module"],
  ])("module filter chip humanizes %s", async (moduleKey, label) => {
    await renderLoaded();
    fireEvent.change(screen.getByPlaceholderText("accessi"), { target: { value: moduleKey } });
    expect(await screen.findByText(`Modulo: ${label}`)).toBeInTheDocument();
  });

  test.each([
    ["docs_only", "Intent: Docs only"],
    ["live_data", "Intent: Live data"],
    ["logic", "Intent: Logic"],
  ])("intent filter chip for %s", async (intent, chip) => {
    await renderLoaded();
    fireEvent.change(screen.getByDisplayValue("Tutti gli intent"), { target: { value: intent } });
    expect(await screen.findByText(chip)).toBeInTheDocument();
  });

  test.each([
    ["docs_only", "Mode: Docs"],
    ["live_data", "Mode: Live"],
  ])("mode filter chip for %s", async (mode, chip) => {
    await renderLoaded();
    fireEvent.change(screen.getByDisplayValue("Tutte le mode"), { target: { value: mode } });
    expect(await screen.findByText(chip)).toBeInTheDocument();
  });

  test.each([
    ["Tutti gli intent", "hybrid", "Intent: Hybrid"],
    ["Tutti gli intent", "mystery", "Intent: mystery"],
    ["Tutte le mode", "unexpected", "Mode: unexpected"],
  ])("chips humanize values outside the select options (%s=%s)", async (displayValue, value, chip) => {
    await renderLoaded();
    const select = screen.getByDisplayValue(displayValue) as HTMLSelectElement;
    const option = document.createElement("option");
    option.value = value;
    option.textContent = value;
    select.appendChild(option);
    fireEvent.change(select, { target: { value } });
    expect(await screen.findByText(chip)).toBeInTheDocument();
  });

  test("table rows humanize mode, intent, module and outcome", async () => {
    mocks.getWikiToolAuditLogs.mockResolvedValue({
      items: [
        makeLog({ id: "a", mode: "docs_only", intent: "docs_only", module_key: "accessi", question_preview: "q-a" }),
        makeLog({ id: "b", mode: "live_data", intent: "live_data", module_key: "operazioni", question_preview: "q-b" }),
        makeLog({ id: "c", mode: "logic", intent: "logic", module_key: "ruolo", question_preview: "q-c" }),
        makeLog({ id: "d", mode: "hybrid", intent: "hybrid", module_key: "wiki", question_preview: "q-d", success: false, found: false }),
        makeLog({ id: "e", mode: "other_mode", intent: "other_intent", module_key: "n/d", question_preview: "q-e" }),
      ],
      total: 5,
      page: 1,
      page_size: 25,
    });
    await renderLoaded();

    const rowFor = (preview: string) => screen.getByText(preview).closest("tr") as HTMLElement;
    expect(within(rowFor("q-a")).getByText("Docs only")).toBeInTheDocument();
    expect(within(rowFor("q-a")).getByText("Docs")).toBeInTheDocument();
    expect(within(rowFor("q-a")).getByText("Accessi")).toBeInTheDocument();
    expect(within(rowFor("q-b")).getByText("Live data")).toBeInTheDocument();
    expect(within(rowFor("q-b")).getByText("Live")).toBeInTheDocument();
    expect(within(rowFor("q-b")).getByText("Operazioni")).toBeInTheDocument();
    expect(within(rowFor("q-c")).getAllByText("Logic")).toHaveLength(2);
    expect(within(rowFor("q-d")).getAllByText("Hybrid")).toHaveLength(2);
    expect(within(rowFor("q-d")).getByText("Denied")).toBeInTheDocument();
    expect(within(rowFor("q-d")).getByText("No match")).toBeInTheDocument();
    expect(within(rowFor("q-e")).getByText("other_mode")).toBeInTheDocument();
    expect(within(rowFor("q-e")).getByText("other_intent")).toBeInTheDocument();
    expect(within(rowFor("q-e")).getByText("Modulo non dichiarato")).toBeInTheDocument();
  });

  test("pagination moves between server pages", async () => {
    mocks.getWikiToolAuditLogs.mockResolvedValue({ items: PAGE_LOGS, total: 60, page: 1, page_size: 25 });
    await renderLoaded();
    expect(screen.getByText("Pagina 1 di 3", { selector: "p.mt-1" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Successiva" }));
    await waitFor(() => expect(mocks.getWikiToolAuditLogs).toHaveBeenLastCalledWith("token", expect.objectContaining({ page: 2 })));
    fireEvent.click(screen.getByRole("button", { name: "Precedente" }));
    await waitFor(() => expect(mocks.getWikiToolAuditLogs).toHaveBeenLastCalledWith("token", expect.objectContaining({ page: 1 })));
  });

  test("refresh reloads the audit", async () => {
    await renderLoaded();
    const calls = mocks.getWikiToolAuditLogs.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Aggiorna" }));
    await waitFor(() => expect(mocks.getWikiToolAuditLogs.mock.calls.length).toBe(calls + 1));
  });

  test("export downloads the CSV with the current filters", async () => {
    const createObjectURL = vi.fn(() => "blob:audit");
    const revokeObjectURL = vi.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    await renderLoaded();
    fireEvent.change(screen.getByDisplayValue("Tutti gli esiti"), { target: { value: "denied" } });
    await waitFor(() => expect(screen.getByText("Esito: Denied")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));

    await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith("blob:audit"));
    expect(mocks.exportWikiToolAuditLogs).toHaveBeenCalledWith("token", {
      username: undefined,
      toolName: undefined,
      moduleKey: undefined,
      intent: undefined,
      mode: undefined,
      success: false,
    });
    expect(click).toHaveBeenCalledTimes(1);
  });

  test("export forwards text, intent and mode filters", async () => {
    Object.assign(URL, { createObjectURL: vi.fn(() => "blob:x"), revokeObjectURL: vi.fn() });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    await renderLoaded();
    fireEvent.change(screen.getByPlaceholderText("username esatto"), { target: { value: "anna" } });
    fireEvent.change(screen.getByPlaceholderText("find_nas_user"), { target: { value: "t" } });
    fireEvent.change(screen.getByPlaceholderText("accessi"), { target: { value: "wiki" } });
    fireEvent.change(screen.getByDisplayValue("Tutti gli intent"), { target: { value: "logic" } });
    fireEvent.change(screen.getByDisplayValue("Tutte le mode"), { target: { value: "live_data" } });
    fireEvent.change(screen.getByDisplayValue("Tutti gli esiti"), { target: { value: "success" } });
    await waitFor(() => expect(screen.getByText("Modulo: Wiki")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
    await waitFor(() =>
      expect(mocks.exportWikiToolAuditLogs).toHaveBeenCalledWith("token", {
        username: "anna",
        toolName: "t",
        moduleKey: "wiki",
        intent: "logic",
        mode: "live_data",
        success: true,
      }),
    );
  });

  test("export omits the conversation filter that the list and summary forward", async () => {
    Object.assign(URL, { createObjectURL: vi.fn(() => "blob:c"), revokeObjectURL: vi.fn() });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    mocks.useSearchParams.mockReturnValue(new URLSearchParams("conversation_id=conv-7"));
    await renderLoaded();

    const [, listParams] = mocks.getWikiToolAuditLogs.mock.calls.at(-1) ?? [];
    const [, summaryParams] = mocks.getWikiToolAuditSummary.mock.calls.at(-1) ?? [];
    expect(Object.keys(listParams).sort()).toEqual(
      ["conversationId", "intent", "mode", "moduleKey", "page", "pageSize", "success", "toolName", "username"],
    );
    expect(Object.keys(summaryParams).sort()).toEqual(
      ["conversationId", "intent", "mode", "moduleKey", "success", "toolName", "username"],
    );
    expect(summaryParams.conversationId).toBe("conv-7");

    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
    await waitFor(() => expect(mocks.exportWikiToolAuditLogs).toHaveBeenCalledTimes(1));
    const [token, exportParams] = mocks.exportWikiToolAuditLogs.mock.calls[0];
    expect(token).toBe("token");
    expect(Object.keys(exportParams)).toEqual(["username", "toolName", "moduleKey", "intent", "mode", "success"]);
    expect(exportParams.success).toBeNull();
  });

  test.each([
    [new Error("export rotto"), "export rotto"],
    ["plain", "Errore export audit Wiki"],
  ])("export failure %# is shown as inline error", async (failure, message) => {
    mocks.exportWikiToolAuditLogs.mockRejectedValue(failure);
    await renderLoaded();
    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByText("Registro operativo Wiki Agent")).toBeInTheDocument();
  });

  test("export without session shows inline error", async () => {
    await renderLoaded();
    mocks.getStoredAccessToken.mockReturnValue(null);
    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
    expect(await screen.findByText("Sessione non disponibile.")).toBeInTheDocument();
    expect(mocks.exportWikiToolAuditLogs).not.toHaveBeenCalled();
  });

  test("detail without session falls back to the selected row", async () => {
    await renderLoaded();
    mocks.getStoredAccessToken.mockReturnValue(null);
    fireEvent.click(screen.getByText("riga uno"));

    const aside = screen.getByText("Dettaglio tool call").closest("aside") as HTMLElement;
    expect(within(aside).getByText("page_tool_a")).toBeInTheDocument();
    expect(within(aside).getByText("riga uno")).toBeInTheDocument();
    expect(within(aside).getByText("Live")).toBeInTheDocument();
    expect(within(aside).getByText("Live data")).toBeInTheDocument();
    expect(within(aside).getByText("Denied")).toBeInTheDocument();
    expect(within(aside).getByText("No match")).toBeInTheDocument();
    expect(within(aside).getByText("mario")).toBeInTheDocument();
    expect(within(aside).getByText("Catasto")).toBeInTheDocument();
    expect(within(aside).getAllByText("n/d")).toHaveLength(4);
    expect(within(aside).getByText("Nessun fallback")).toBeInTheDocument();
    expect(within(aside).getAllByText("0")).toHaveLength(2);
    expect(within(aside).getByText("Nessun record correlato.")).toBeInTheDocument();
    expect(within(aside).queryByText("Apri conversazione")).not.toBeInTheDocument();
    expect(within(aside).getByText("Apri contesto modulo").getAttribute("href")).toBe("/catasto");
    expect(mocks.getWikiToolAuditLogDetail).not.toHaveBeenCalled();
  });

  test.each([
    ["n/d", "Nessun fallback"],
    ["docs_only", "Docs only"],
    ["docs_insufficient_context", "Contesto docs insufficiente"],
    ["unsupported_access_request", "Richiesta accesso bloccata"],
    ["unsupported_action_request", "Richiesta azione bloccata"],
    ["unsupported_external_live", "Richiesta live esterna bloccata"],
    ["other_reason", "other_reason"],
  ])("detail humanizes fallback %s", async (fallback, label) => {
    mocks.getWikiToolAuditLogDetail.mockResolvedValue({ item: makeLog({ id: "row-1", intent: "logic", fallback_reason: fallback }) });
    await renderLoaded();
    fireEvent.click(screen.getByText("riga uno"));
    const aside = screen.getByText("Dettaglio tool call").closest("aside") as HTMLElement;
    expect(await within(aside).findByText(label)).toBeInTheDocument();
  });

  test("detail shows context link, conversation and related navigation", async () => {
    mocks.getWikiToolAuditLogDetail.mockResolvedValueOnce({
      item: makeLog({
        id: "row-1",
        tool_name: "detail_tool",
        question_preview: "dettaglio",
        conversation_id: "conv-7",
        entity_key: "riordino.practices.p-1",
        module_key: "riordino",
        entity_label: "Pratica",
        context_article: "RIORDINO.md",
        response_excerpt: "estratto",
        docs_source_count: 4,
        evidence_count: 5,
      }),
    });
    mocks.getWikiToolAuditRelatedLogs.mockResolvedValueOnce({
      items: [makeLog({ id: "row-3", tool_name: "related_tool", question_preview: "correlata" })],
    });
    await renderLoaded();
    fireEvent.click(screen.getByText("riga uno"));

    const aside = screen.getByText("Dettaglio tool call").closest("aside") as HTMLElement;
    const contextLink = await within(aside).findByText("Apri contesto modulo");
    expect(contextLink.getAttribute("href")).toBe("/riordino/pratiche/p-1");
    expect(within(aside).getByText("Apri conversazione").getAttribute("href")).toBe("/wiki?conversation=conv-7");
    expect(within(aside).getByText("estratto")).toBeInTheDocument();
    expect(within(aside).getByText("4")).toBeInTheDocument();
    expect(within(aside).getByText("5")).toBeInTheDocument();
    expect(mocks.getWikiToolAuditRelatedLogs).toHaveBeenCalledWith("token", "row-1", { limit: 8 });
    expect(mocks.resolveWikiConversationContextLink).toHaveBeenCalledWith("token", {
      entityKey: "riordino.practices.p-1",
      moduleKey: "riordino",
    });

    fireEvent.click(within(aside).getByText("correlata"));
    await waitFor(() => expect(mocks.getWikiToolAuditLogDetail).toHaveBeenLastCalledWith("token", "row-3"));
    expect(await within(aside).findByText("riga tre")).toBeInTheDocument();
  });

  test("detail loading state and failure fallback", async () => {
    let rejectDetail: (reason: unknown) => void = () => undefined;
    mocks.getWikiToolAuditLogDetail.mockReturnValueOnce(new Promise((_resolve, reject) => { rejectDetail = reject; }));
    await renderLoaded();
    fireEvent.click(screen.getByText("riga due"));

    const aside = screen.getByText("Dettaglio tool call").closest("aside") as HTMLElement;
    expect(await within(aside).findByText("Caricamento dettaglio audit...")).toBeInTheDocument();
    rejectDetail(new Error("detail failed"));

    expect(await within(aside).findByText("Nessun record correlato.")).toBeInTheDocument();
    expect(within(aside).getByText("riga due")).toBeInTheDocument();
    expect(within(aside).getByText("Successo")).toBeInTheDocument();
    expect(within(aside).getByText("Found")).toBeInTheDocument();
  });

  test.each([
    {
      name: "summary present",
      summary: makeSummary(),
      logs: PAGE_LOGS,
      expected: { docs: "5", noMatch: "2", latency: "120 ms" },
    },
    {
      name: "summary missing",
      summary: null,
      logs: [
        makeLog({ id: "docs-1", mode: "docs_only", found: false, latency_ms: 300 }),
        makeLog({ id: "docs-2", mode: "docs_only", found: true, latency_ms: 500 }),
        makeLog({ id: "docs-3", mode: "docs_only", found: true, latency_ms: 400 }),
      ],
      expected: { docs: "3", noMatch: "1", latency: "400 ms" },
    },
  ])("hero and metric cards share the no-match, docs-only and latency fallbacks ($name)", async ({ summary, logs, expected }) => {
    mocks.getWikiToolAuditSummary.mockResolvedValue(summary);
    mocks.getWikiToolAuditLogs.mockResolvedValue({ items: logs, total: logs.length, page: 1, page_size: 25 });
    await renderLoaded();

    const heroValue = (label: string) =>
      screen.getByText(label, { selector: "div.rounded-2xl > p.uppercase" }).nextElementSibling?.textContent;
    const metricCardText = (label: string) =>
      screen
        .getAllByText(label)
        .map((element) => element.closest(".metric-card"))
        .find((element): element is Element => element !== null)?.textContent;

    expect(heroValue("Fallback docs")).toBe(expected.docs);
    expect(heroValue("No match")).toBe(expected.noMatch);
    expect(heroValue("Latenza media")).toBe(expected.latency);
    expect(metricCardText("Docs only")).toBe(`Docs only${expected.docs}Fallback documentali puri`);
    expect(metricCardText("No match")).toBe(`No match${expected.noMatch}Risposte senza match utile`);
    expect(screen.getByText(`Latenza media ${expected.latency}`)).toBeInTheDocument();
  });
});
