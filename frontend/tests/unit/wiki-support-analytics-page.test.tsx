import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { WikiSupportAnalyticsPage } from "@/features/wiki/WikiSupportAnalyticsPage";
import type {
  WikiSupportAnalyticsSeriesPoint,
  WikiSupportAnalyticsSummary,
  WikiSupportCluster,
  WikiSupportInsight,
} from "@/types/api";

const mocks = vi.hoisted(() => ({
  getStoredAccessToken: vi.fn(),
  getWikiSupportAnalyticsClusters: vi.fn(),
  getWikiSupportAnalyticsInsights: vi.fn(),
  getWikiSupportAnalyticsSeries: vi.fn(),
  getWikiSupportAnalyticsSummary: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getStoredAccessToken: mocks.getStoredAccessToken,
}));

vi.mock("@/lib/api", () => ({
  getWikiSupportAnalyticsClusters: mocks.getWikiSupportAnalyticsClusters,
  getWikiSupportAnalyticsInsights: mocks.getWikiSupportAnalyticsInsights,
  getWikiSupportAnalyticsSeries: mocks.getWikiSupportAnalyticsSeries,
  getWikiSupportAnalyticsSummary: mocks.getWikiSupportAnalyticsSummary,
}));

function counts(keys: string[]) {
  return keys.map((key, index) => ({ key, count: index + 1 }));
}

const SUMMARY: WikiSupportAnalyticsSummary = {
  total_requests: 20,
  open_requests: 11,
  assigned_requests: 15,
  resolved_requests: 9,
  urgent_requests: 3,
  high_severity_requests: 4,
  feature_requests: 5,
  bug_reports: 6,
  access_issues: 7,
  data_issues: 8,
  help_requests: 12,
  duplicate_requests: 2,
  canonical_cases: 13,
  reopened_requests: 14,
  no_match_origin_requests: 1,
  guardrail_origin_requests: 16,
  docs_only_origin_requests: 17,
  linked_ticket_requests: 10,
  delivery_started_requests: 18,
  released_requests: 19,
  wont_do_requests: 21,
  top_request_types: counts([
    "help_request",
    "bug_report",
    "feature_request",
    "access_issue",
    "data_issue",
    "other_request",
    "n/d",
    "",
    "custom_type",
  ]),
  top_modules: counts(["rete", "wiki", "accessi", "catasto", "ruolo", "operazioni", "Modulo non dichiarato", "n/d", "", "altro"]),
  top_statuses: counts([
    "new",
    "triaged",
    "investigating",
    "waiting_user",
    "planned",
    "resolved",
    "duplicate",
    "rejected",
    "n/d",
    "",
    "other_status",
  ]),
  top_priorities: counts(["P1"]),
  top_severities: counts(["low", "medium", "high", "critical", "n/d", "", "extreme"]),
  top_delivery_statuses: counts([
    "discovery",
    "planned",
    "in_progress",
    "released",
    "wont_do",
    "Delivery non dichiarato",
    "n/d",
    "",
    "later",
  ]),
  top_pages: [],
  top_assignees: [],
  top_creators: [],
  top_impact_scopes: counts(["single_user", "team", "office", "global", "Impatto non dichiarato", "n/d", "", "planet"]),
  top_source_channels: [],
};

function point(metricDate: string, base: number): WikiSupportAnalyticsSeriesPoint {
  return {
    metric_date: metricDate,
    period_label: `label-${metricDate}`,
    created_count: base + 1,
    resolved_count: base + 2,
    open_count: base + 3,
    feature_request_count: base + 4,
    bug_report_count: base + 5,
    help_request_count: 0,
    access_issue_count: 0,
    data_issue_count: 0,
    urgent_count: base + 6,
    high_severity_count: base + 7,
  } as WikiSupportAnalyticsSeriesPoint;
}

const SERIES = [point("2026-06-10", 0), point("2026-06-11", 10)];

const CLUSTERS: WikiSupportCluster[] = [
  {
    cluster_key: "c-full",
    title: "Cluster completo",
    request_type: "bug_report",
    module_key: "catasto",
    page_path: "/catasto/x",
    total_requests: 31,
    open_requests: 32,
    duplicate_requests: 33,
    affected_users: 34,
    canonical_case_count: 35,
    latest_created_at: "2026-06-10T10:00:00Z",
    sample_questions: ["Domanda uno", "Domanda due"],
  },
  {
    cluster_key: "c-bare",
    title: "Cluster essenziale",
    request_type: "n/d",
    module_key: null,
    page_path: null,
    total_requests: 41,
    open_requests: 42,
    duplicate_requests: 43,
    affected_users: 44,
    canonical_case_count: 45,
    latest_created_at: "2026-06-10T10:00:00Z",
    sample_questions: [],
  },
];

const INSIGHTS: WikiSupportInsight[] = [
  {
    insight_type: "gap",
    title: "Insight critico",
    description: "Descrizione critica",
    severity: "critical",
    metric_value: 0,
    action_hint: "Aggiorna la guida",
    related_key: "wiki",
  },
  {
    insight_type: "trend",
    title: "Insight warning",
    description: "Descrizione warning",
    severity: "warning",
    metric_value: null,
    action_hint: null,
    related_key: null,
  },
  {
    insight_type: "info",
    title: "Insight info",
    description: "Descrizione info",
    severity: "info",
    metric_value: "12%",
    action_hint: null,
    related_key: null,
  },
];

function mockLoadedResponses() {
  mocks.getWikiSupportAnalyticsSummary.mockResolvedValue(SUMMARY);
  mocks.getWikiSupportAnalyticsSeries.mockResolvedValue({ items: SERIES });
  mocks.getWikiSupportAnalyticsClusters.mockResolvedValue({ items: CLUSTERS });
  mocks.getWikiSupportAnalyticsInsights.mockResolvedValue({ items: INSIGHTS });
}

function cardText(label: string): string | null | undefined {
  return screen.getAllByText(label)[0].parentElement?.textContent;
}

function listEntries(title: string): string[] {
  const article = screen.getByText(title).closest("article") as HTMLElement;
  return Array.from(article.querySelectorAll("div.flex")).map((row) =>
    Array.from(row.querySelectorAll("span"))
      .map((span) => span.textContent)
      .join("="),
  );
}

function signalValue(prefix: string): string | null | undefined {
  return screen.getByText(prefix).querySelector("span")?.textContent;
}

async function waitForAllLoads(callCount = 1) {
  await waitFor(() => {
    expect(mocks.getWikiSupportAnalyticsSummary).toHaveBeenCalledTimes(callCount);
    expect(mocks.getWikiSupportAnalyticsSeries).toHaveBeenCalledTimes(callCount);
    expect(mocks.getWikiSupportAnalyticsClusters).toHaveBeenCalledTimes(callCount);
    expect(mocks.getWikiSupportAnalyticsInsights).toHaveBeenCalledTimes(callCount);
  });
}

describe("WikiSupportAnalyticsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getStoredAccessToken.mockReturnValue("token");
  });

  test("shows the session error without calling the APIs when no token is stored", async () => {
    mocks.getStoredAccessToken.mockReturnValue(null);

    render(<WikiSupportAnalyticsPage />);

    expect(await screen.findByText("Analytics supporto non disponibili")).toBeInTheDocument();
    expect(screen.getByText("Sessione non disponibile.")).toBeInTheDocument();
    expect(mocks.getWikiSupportAnalyticsSummary).not.toHaveBeenCalled();
    expect(screen.queryByText("Support Analytics")).not.toBeInTheDocument();
  });

  test("shows the Error message when a request fails", async () => {
    mockLoadedResponses();
    mocks.getWikiSupportAnalyticsSeries.mockRejectedValue(new Error("Serie non disponibile"));

    render(<WikiSupportAnalyticsPage />);

    expect(await screen.findByText("Serie non disponibile")).toBeInTheDocument();
    expect(screen.getByText("Analytics supporto non disponibili")).toBeInTheDocument();
  });

  test("falls back to the generic message when the rejection is not an Error", async () => {
    mockLoadedResponses();
    mocks.getWikiSupportAnalyticsInsights.mockRejectedValue("boom");

    render(<WikiSupportAnalyticsPage />);

    expect(await screen.findByText("Errore caricamento analytics supporto")).toBeInTheDocument();
  });

  test("renders zero defaults while the first load is pending", async () => {
    const pending = new Promise<never>(() => undefined);
    mocks.getWikiSupportAnalyticsSummary.mockReturnValue(pending);
    mocks.getWikiSupportAnalyticsSeries.mockReturnValue(pending);
    mocks.getWikiSupportAnalyticsClusters.mockReturnValue(pending);
    mocks.getWikiSupportAnalyticsInsights.mockReturnValue(pending);

    render(<WikiSupportAnalyticsPage />);
    await waitForAllLoads();

    expect(cardText("Resolution rate")).toBe("Resolution rate0%0 casi risolti");
    expect(cardText("Coverage ownership")).toBe("Coverage ownership0%0 casi assegnati");
    expect(cardText("Urgency pressure")).toBe("Urgency pressure0%0 casi urgenti");
    expect(cardText("Severità alta")).toBe("Severità alta0high + critical nella finestra");

    expect(signalValue("Modulo dominante:")).toBe("Modulo non dichiarato");
    expect(signalValue("Richiesta dominante:")).toBe("Tipo non dichiarato");
    expect(signalValue("Impatto prevalente:")).toBe("Impatto non dichiarato");
    expect(signalValue("Duplicate pressure:")).toBe("0%");
    expect(signalValue("Ticket collegati:")).toBe("0%");
    expect(signalValue("Snapshot più recente:")).toBe("n/d");

    expect(cardText("Richieste totali")).toBe("Richieste totali0Ultimo snapshot n/d");
    expect(cardText("Aperte")).toBe("Aperte0da lavorare o seguire");
    expect(cardText("Feature")).toBe("Feature0bisogni prodotto");
    expect(cardText("Bug / anomalie")).toBe("Bug / anomalie0malfunzionamenti segnalati");
    expect(cardText("Accessi / dati")).toBe("Accessi / dati0frizioni operative");
    expect(cardText("Help request")).toBe("Help request0richieste di supporto");
    expect(cardText("Duplicati")).toBe("Duplicati00 casi canonici");
    expect(cardText("Riaperture")).toBe("Riaperture0feedback non risolto");
    expect(cardText("Origine no match")).toBe("Origine no match00% del totale");
    expect(cardText("Origine guardrail")).toBe("Origine guardrail0richieste bloccate dal router");
    expect(cardText("Ticket collegati")).toBe("Ticket collegati00% del backlog");
    expect(cardText("Delivery attivo")).toBe("Delivery attivo00 rilasciate · 0 won't do");

    for (const title of [
      "Nuove richieste per giorno",
      "Top tipi richiesta",
      "Top moduli",
      "Top stati",
      "Top severità",
      "Top delivery",
      "Top impatto",
      "Top priorità",
      "Canali di origine",
      "Top assegnatari",
      "Top autori",
      "Pagine più segnalate",
    ]) {
      const article = screen.getByText(title).closest("article") as HTMLElement;
      expect(within(article).getByText("Nessun dato disponibile.")).toBeInTheDocument();
    }
    expect(screen.getByText("Insight non disponibili")).toBeInTheDocument();
    expect(screen.getByText("Cluster non disponibili")).toBeInTheDocument();
    expect(screen.getByText("ultimi 30 giorni")).toBeInTheDocument();
  });

  test("renders loaded summary, rates, humanized lists, trends, insights and clusters", async () => {
    mockLoadedResponses();

    render(<WikiSupportAnalyticsPage />);
    await waitForAllLoads();
    expect(await screen.findByText("Cluster completo")).toBeInTheDocument();

    expect(mocks.getWikiSupportAnalyticsSummary).toHaveBeenCalledWith("token", { days: 30, deliveryStatus: null, ticketLinked: null });
    expect(mocks.getWikiSupportAnalyticsSeries).toHaveBeenCalledWith("token", { days: 30, deliveryStatus: null, ticketLinked: null });
    expect(mocks.getWikiSupportAnalyticsClusters).toHaveBeenCalledWith("token", {
      days: 30,
      deliveryStatus: null,
      ticketLinked: null,
      limit: 8,
    });
    expect(mocks.getWikiSupportAnalyticsInsights).toHaveBeenCalledWith("token", { days: 30, deliveryStatus: null, ticketLinked: null });

    expect(cardText("Resolution rate")).toBe("Resolution rate45%9 casi risolti");
    expect(cardText("Coverage ownership")).toBe("Coverage ownership75%15 casi assegnati");
    expect(cardText("Urgency pressure")).toBe("Urgency pressure15%3 casi urgenti");
    expect(cardText("Severità alta")).toBe("Severità alta4high + critical nella finestra");

    expect(signalValue("Modulo dominante:")).toBe("Rete");
    expect(signalValue("Richiesta dominante:")).toBe("Supporto operativo");
    expect(signalValue("Impatto prevalente:")).toBe("Utente singolo");
    expect(signalValue("Duplicate pressure:")).toBe("10%");
    expect(signalValue("Ticket collegati:")).toBe("50%");
    expect(signalValue("Snapshot più recente:")).toBe("label-2026-06-11");

    expect(cardText("Richieste totali")).toBe("Richieste totali20Ultimo snapshot label-2026-06-11");
    expect(cardText("Aperte")).toBe("Aperte11da lavorare o seguire");
    expect(cardText("Feature")).toBe("Feature5bisogni prodotto");
    expect(cardText("Bug / anomalie")).toBe("Bug / anomalie6malfunzionamenti segnalati");
    expect(cardText("Accessi / dati")).toBe("Accessi / dati15frizioni operative");
    expect(cardText("Help request")).toBe("Help request12richieste di supporto");
    expect(cardText("Duplicati")).toBe("Duplicati213 casi canonici");
    expect(cardText("Riaperture")).toBe("Riaperture14feedback non risolto");
    expect(cardText("Origine no match")).toBe("Origine no match15% del totale");
    expect(cardText("Origine guardrail")).toBe("Origine guardrail16richieste bloccate dal router");
    expect(cardText("Ticket collegati")).toBe("Ticket collegati1050% del backlog");
    expect(cardText("Delivery attivo")).toBe("Delivery attivo1819 rilasciate · 21 won't do");

    expect(listEntries("Top tipi richiesta")).toEqual([
      "Supporto operativo=1",
      "Problema / anomalia=2",
      "Nuova funzionalità=3",
      "Problema di accesso=4",
      "Problema dati=5",
      "Altro=6",
      "Tipo non dichiarato=7",
      "Tipo non dichiarato=8",
      "custom_type=9",
    ]);
    expect(listEntries("Top moduli")).toEqual([
      "Rete=1",
      "Wiki=2",
      "Accessi=3",
      "Catasto=4",
      "Ruolo=5",
      "Operazioni=6",
      "Modulo non dichiarato=7",
      "Modulo non dichiarato=8",
      "Modulo non dichiarato=9",
      "altro=10",
    ]);
    expect(listEntries("Top stati")).toEqual([
      "Nuova=1",
      "Triaged=2",
      "Investigating=3",
      "Waiting user=4",
      "Planned=5",
      "Resolved=6",
      "Duplicate=7",
      "Rejected=8",
      "Stato non dichiarato=9",
      "Stato non dichiarato=10",
      "other_status=11",
    ]);
    expect(listEntries("Top severità")).toEqual([
      "Bassa=1",
      "Media=2",
      "Alta=3",
      "Critica=4",
      "Severità non dichiarata=5",
      "Severità non dichiarata=6",
      "extreme=7",
    ]);
    expect(listEntries("Top delivery")).toEqual([
      "Discovery=1",
      "Planned=2",
      "In progress=3",
      "Released=4",
      "Won't do=5",
      "Delivery non dichiarato=6",
      "Delivery non dichiarato=7",
      "Delivery non dichiarato=8",
      "later=9",
    ]);
    expect(listEntries("Top impatto")).toEqual([
      "Utente singolo=1",
      "Team=2",
      "Ufficio=3",
      "Globale=4",
      "Impatto non dichiarato=5",
      "Impatto non dichiarato=6",
      "Impatto non dichiarato=7",
      "planet=8",
    ]);
    expect(listEntries("Top priorità")).toEqual(["P1=1"]);
    const sourceChannels = screen.getByText("Canali di origine").closest("article") as HTMLElement;
    expect(within(sourceChannels).getByText("Nessun dato disponibile.")).toBeInTheDocument();

    expect(listEntries("Nuove richieste per giorno")).toEqual(["label-2026-06-10=1", "label-2026-06-11=11"]);
    expect(listEntries("Casi risolti per giorno")).toEqual(["label-2026-06-10=2", "label-2026-06-11=12"]);
    expect(listEntries("Pressione aperti per giorno")).toEqual(["label-2026-06-10=3", "label-2026-06-11=13"]);
    expect(listEntries("Feature richieste per giorno")).toEqual(["label-2026-06-10=4", "label-2026-06-11=14"]);
    expect(listEntries("Bug / anomalie per giorno")).toEqual(["label-2026-06-10=5", "label-2026-06-11=15"]);
    expect(listEntries("Urgenze per giorno")).toEqual(["label-2026-06-10=6", "label-2026-06-11=16"]);

    const critical = screen.getByText("Insight critico").closest("article") as HTMLElement;
    expect(critical.className).toContain("border-rose-200 bg-rose-50 text-rose-900");
    expect(within(critical).getByText("Segnale: 0")).toBeInTheDocument();
    expect(within(critical).getByText("critical")).toBeInTheDocument();
    expect(within(critical).getByText("Descrizione critica")).toBeInTheDocument();
    expect(within(critical).getByText("wiki")).toBeInTheDocument();
    expect(within(critical).getByText("Azione consigliata:").parentElement?.textContent).toBe("Azione consigliata: Aggiorna la guida");

    const warning = screen.getByText("Insight warning").closest("article") as HTMLElement;
    expect(warning.className).toContain("border-amber-200 bg-amber-50 text-amber-950");
    expect(within(warning).getByText("Segnale qualitativo")).toBeInTheDocument();
    expect(within(warning).queryByText(/Riferimento:/)).not.toBeInTheDocument();
    expect(within(warning).queryByText("Azione consigliata:")).not.toBeInTheDocument();

    const info = screen.getByText("Insight info").closest("article") as HTMLElement;
    expect(info.className).toContain("border-sky-200 bg-sky-50 text-sky-950");
    expect(within(info).getByText("Segnale: 12%")).toBeInTheDocument();

    const fullCluster = screen.getByText("Cluster completo").closest("article") as HTMLElement;
    expect(within(fullCluster).getByText("Problema / anomalia · Catasto · /catasto/x")).toBeInTheDocument();
    expect(within(fullCluster).getByText("31 casi")).toBeInTheDocument();
    expect(within(fullCluster).getByText("Aperti").nextElementSibling?.textContent).toBe("32");
    expect(within(fullCluster).getByText("Duplicati").nextElementSibling?.textContent).toBe("33");
    expect(within(fullCluster).getByText("Utenti").nextElementSibling?.textContent).toBe("34");
    expect(within(fullCluster).getByText("Canonici").nextElementSibling?.textContent).toBe("35");
    expect(within(fullCluster).getByText("Domanda uno")).toBeInTheDocument();
    expect(within(fullCluster).getByText("Domanda due")).toBeInTheDocument();

    const bareCluster = screen.getByText("Cluster essenziale").closest("article") as HTMLElement;
    expect(within(bareCluster).getByText("Tipo non dichiarato")).toBeInTheDocument();
    expect(within(bareCluster).getByText("41 casi")).toBeInTheDocument();
    expect(within(bareCluster).getByText("Esempi reali").parentElement?.children).toHaveLength(1);
  });

  test("reloads with the selected window, delivery and ticket filters", async () => {
    mockLoadedResponses();

    render(<WikiSupportAnalyticsPage />);
    await waitForAllLoads();
    expect(await screen.findByText("Cluster completo")).toBeInTheDocument();

    const windowSelect = screen.getByText("Finestra", { selector: "span" }).closest("label")?.querySelector("select") as HTMLSelectElement;
    fireEvent.change(windowSelect, { target: { value: "60" } });
    await waitForAllLoads(2);
    expect(mocks.getWikiSupportAnalyticsSummary).toHaveBeenLastCalledWith("token", { days: 60, deliveryStatus: null, ticketLinked: null });
    expect(await screen.findByText("ultimi 60 giorni")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "14g" }));
    await waitForAllLoads(3);
    expect(mocks.getWikiSupportAnalyticsSummary).toHaveBeenLastCalledWith("token", { days: 14, deliveryStatus: null, ticketLinked: null });
    expect(await screen.findByText("ultimi 14 giorni")).toBeInTheDocument();
    expect(windowSelect.value).toBe("14");

    const deliverySelect = screen.getByDisplayValue("Tutto il delivery") as HTMLSelectElement;
    fireEvent.change(deliverySelect, { target: { value: "missing" } });
    await waitForAllLoads(4);
    expect(mocks.getWikiSupportAnalyticsSummary).toHaveBeenLastCalledWith("token", { days: 14, deliveryStatus: "missing", ticketLinked: null });

    const ticketSelect = screen.getByDisplayValue("Tutti i ticket") as HTMLSelectElement;
    fireEvent.change(ticketSelect, { target: { value: "unlinked" } });
    await waitForAllLoads(5);
    expect(mocks.getWikiSupportAnalyticsClusters).toHaveBeenLastCalledWith("token", {
      days: 14,
      deliveryStatus: "missing",
      ticketLinked: false,
      limit: 8,
    });
    expect(await screen.findByText("Cluster completo")).toBeInTheDocument();
  });
});
