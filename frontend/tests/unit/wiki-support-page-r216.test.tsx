import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { WikiSupportPage } from "@/features/wiki/WikiSupportPage";
import type { WikiMyRequestsSummary, WikiRequest } from "@/types/api";

const mocks = vi.hoisted(() => ({
  createWikiRequestWithArtifacts: vi.fn(),
  getMyWikiRequests: vi.fn(),
  getMyWikiRequestsSummary: vi.fn(),
  markWikiRequestViewed: vi.fn(),
  reopenWikiRequest: vi.fn(),
  updateWikiRequestFeedback: vi.fn(),
  getStoredAccessToken: vi.fn(),
  useSearchParams: vi.fn(),
  captureWikiRequestArtifacts: vi.fn(),
  consumeWikiSupportDraft: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ getStoredAccessToken: mocks.getStoredAccessToken }));

vi.mock("@/lib/api", () => ({
  createWikiRequestWithArtifacts: mocks.createWikiRequestWithArtifacts,
  getMyWikiRequests: mocks.getMyWikiRequests,
  getMyWikiRequestsSummary: mocks.getMyWikiRequestsSummary,
  markWikiRequestViewed: mocks.markWikiRequestViewed,
  reopenWikiRequest: mocks.reopenWikiRequest,
  updateWikiRequestFeedback: mocks.updateWikiRequestFeedback,
}));

vi.mock("@/features/wiki/request-support", async () => ({
  captureWikiRequestArtifacts: mocks.captureWikiRequestArtifacts,
  consumeWikiSupportDraft: mocks.consumeWikiSupportDraft,
  // Real payload normalization: only the artifact capture/draft side effects are mocked.
  trimmedOrNull: (
    await vi.importActual<typeof import("@/features/wiki/request-support-payload")>("@/features/wiki/request-support-payload")
  ).trimmedOrNull,
}));

vi.mock("next/navigation", () => ({ useSearchParams: mocks.useSearchParams }));

function makeRequest(overrides: Partial<WikiRequest> = {}): WikiRequest {
  return {
    id: "req-1",
    user_question: "Domanda uno",
    agent_response: null,
    category: "support_request",
    request_type: "help_request",
    status: "new",
    priority: "medium",
    severity: "medium",
    created_by: "utente",
    assigned_to: null,
    assigned_to_name: null,
    module_key: "catasto",
    page_path: null,
    source_channel: "support_page",
    impact_scope: "single_user",
    conversation_id: null,
    context_article: null,
    context_entity_key: null,
    dedupe_key: null,
    canonical_request_id: null,
    canonical_request_question: null,
    canonical_request_status: null,
    desired_outcome: null,
    observed_behavior: null,
    expected_behavior: null,
    resolution_message: null,
    external_ticket_key: null,
    external_ticket_url: null,
    delivery_status: null,
    delivery_notes: null,
    last_admin_update_at: null,
    user_last_viewed_at: null,
    has_unread_update: false,
    user_feedback_rating: null,
    user_feedback_notes: null,
    user_feedback_submitted_at: null,
    admin_notes: null,
    created_at: "2026-06-10T10:00:00Z",
    updated_at: "2026-06-10T10:00:00Z",
    ...overrides,
  };
}

function makeSummary(overrides: Partial<WikiMyRequestsSummary> = {}): WikiMyRequestsSummary {
  return {
    total_requests: 4,
    open_requests: 3,
    unread_updates: 2,
    waiting_user_requests: 1,
    resolved_feedback_pending: 5,
    ...overrides,
  };
}

function field(label: string): HTMLInputElement {
  const span = screen.getAllByText(label, { selector: "label > span" })[0];
  return span.parentElement?.querySelector("input, select, textarea") as HTMLInputElement;
}

function cardValue(label: string): string | null | undefined {
  return screen.getByText(label).parentElement?.querySelector("p:nth-of-type(2)")?.textContent;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function renderLoaded(items: WikiRequest[], summary: WikiMyRequestsSummary | null = makeSummary()) {
  mocks.getMyWikiRequests.mockResolvedValue(items);
  mocks.getMyWikiRequestsSummary.mockResolvedValue(summary);
  render(<WikiSupportPage />);
  await waitFor(() => expect(mocks.getMyWikiRequestsSummary).toHaveBeenCalled());
  if (items.length > 0) {
    await screen.findByText("Stato della richiesta selezionata");
    await waitFor(() => expect(screen.getAllByText(items[0].user_question).length).toBeGreaterThan(0));
  } else {
    await act(async () => {});
  }
}

describe("WikiSupportPage characterization (R216)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getStoredAccessToken.mockReturnValue("token");
    mocks.useSearchParams.mockReturnValue(new URLSearchParams());
    mocks.captureWikiRequestArtifacts.mockResolvedValue({ captured: true });
    mocks.consumeWikiSupportDraft.mockReturnValue(null);
    mocks.getMyWikiRequests.mockResolvedValue([]);
    mocks.getMyWikiRequestsSummary.mockResolvedValue(makeSummary());
    mocks.markWikiRequestViewed.mockImplementation(async (_token: string, id: string) => makeRequest({ id, has_unread_update: false }));
  });

  test("prefills the form and context surfaces from the search params", async () => {
    mocks.useSearchParams.mockReturnValue(
      new URLSearchParams(
        "request_type=bug_report&intent=data_issue&question=Errore%20mappa&answer=Risposta&module_key=catasto&page_path=%2Fcatasto&context_article=doc.md&conversation_id=conv-1&desired_outcome=Fix&observed_behavior=Crash&expected_behavior=Ok&draft_id=d-1",
      ),
    );
    await renderLoaded([]);

    expect(field("Domanda o sintesi problema").value).toBe("Errore mappa");
    expect(field("Risposta del Wiki").value).toBe("Risposta");
    expect(field("Modulo").value).toBe("catasto");
    expect(field("Pagina").value).toBe("/catasto");
    expect(field("Contesto articolo").value).toBe("doc.md");
    expect(field("Conversation ID").value).toBe("conv-1");
    expect(field("Esito desiderato").value).toBe("Fix");
    expect(field("Comportamento osservato").value).toBe("Crash");
    expect(field("Comportamento atteso").value).toBe("Ok");
    expect(field("Tipo richiesta").value).toBe("bug_report");
    expect(screen.getAllByText("Problema / anomalia").length).toBeGreaterThan(1);

    expect(screen.getByText("3/3")).toBeInTheDocument();
    expect(screen.getByText("3/3 completi")).toBeInTheDocument();
    expect(screen.getByText("Pronta all&apos;invio")).toBeInTheDocument();
    expect(screen.getByText("Il caso ha abbastanza contesto per un triage rapido.")).toBeInTheDocument();
    expect(cardValue("Contesto")).toBe("5");
    expect(screen.getByText("5 riferimenti agganciati")).toBeInTheDocument();
    expect(screen.getByText("Snapshot del caso pronto")).toBeInTheDocument();
    expect(screen.getByText("Artifact pronti")).toBeInTheDocument();
    expect(screen.getAllByText("Modulo: catasto")).toHaveLength(2);
    expect(screen.getAllByText("Pagina: /catasto")).toHaveLength(2);
    expect(screen.getAllByText("Conversazione: conv-1")).toHaveLength(2);
    expect(screen.getAllByText("Articolo: doc.md")).toHaveLength(2);
    expect(screen.getByText("Riferimenti agganciati")).toBeInTheDocument();
    expect(screen.getAllByText("Ok", { selector: "span.text-xs" })).toHaveLength(3);
  });

  test("falls back to the intent param and to defaults", async () => {
    mocks.useSearchParams.mockReturnValue(new URLSearchParams("intent=data_issue"));
    await renderLoaded([]);
    expect(field("Tipo richiesta").value).toBe("data_issue");
    expect(screen.getByText("0/3")).toBeInTheDocument();
    expect(cardValue("Contesto")).toBe("0");
    expect(screen.getByText("Compilazione guidata")).toBeInTheDocument();
    expect(screen.getByText("Nessun contesto strutturato precompilato")).toBeInTheDocument();
    expect(screen.getByText("Contesto da completare")).toBeInTheDocument();
    expect(screen.getByText(/Nessun contesto precompilato: puoi comunque/)).toBeInTheDocument();
    expect(screen.queryByText("Snapshot del caso pronto")).toBeNull();
    expect(screen.queryByText("Artifact pronti")).toBeNull();
    expect(screen.queryByText("Riferimenti agganciati")).toBeNull();
    expect(screen.getAllByText("Manca", { selector: "span.text-xs" })).toHaveLength(3);
    expect(screen.getByText("Aggiungi almeno sintesi, contesto e un dettaglio operativo per ridurre i passaggi successivi.")).toBeInTheDocument();
    expect(screen.getByText("Nessuna richiesta registrata dal tuo account.")).toBeInTheDocument();
    expect(screen.getByText("Seleziona una richiesta per leggere gli ultimi aggiornamenti.")).toBeInTheDocument();
  });

  test("uses help_request when no type param is present and the first option for unknown types", async () => {
    mocks.useSearchParams.mockReturnValue(new URLSearchParams("request_type=bogus"));
    await renderLoaded([]);
    expect(screen.getAllByText("Supporto operativo").length).toBeGreaterThan(1);
    expect(screen.getAllByText("Ti serve una mano per capire o completare un flusso.").length).toBeGreaterThan(1);
  });

  test("each detail field completes the case-detail checklist item", async () => {
    await renderLoaded([]);
    for (const label of ["Comportamento osservato", "Esito desiderato", "Comportamento atteso"]) {
      fireEvent.change(field(label), { target: { value: "x" } });
      expect(screen.getByText("1/3 completi")).toBeInTheDocument();
      fireEvent.change(field(label), { target: { value: "  " } });
      expect(screen.getByText("0/3 completi")).toBeInTheDocument();
    }
    fireEvent.change(field("Domanda o sintesi problema"), { target: { value: "q" } });
    expect(screen.getByText("1/3 completi")).toBeInTheDocument();
  });

  test("updates type, severity and impact labels", async () => {
    await renderLoaded([]);
    fireEvent.click(screen.getByRole("button", { name: /Nuova funzionalità/ }));
    expect(screen.getByText("Stai proponendo un miglioramento o una nuova capacità.", { selector: "p.max-w-\\[16rem\\]" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Nuova funzionalità/ }).className).toContain("border-[#1D4E35]");
    expect(screen.getByRole("button", { name: /Problema dati/ }).className).toContain("border-[#e8ece5]");
    fireEvent.change(field("Tipo richiesta"), { target: { value: "other_request" } });
    expect(screen.getAllByText("question").length).toBeGreaterThan(0);

    fireEvent.change(field("Severità"), { target: { value: "critical" } });
    fireEvent.change(field("Impatto"), { target: { value: "global" } });
    expect(screen.getAllByText("Critica · Tutto GAIA")).toHaveLength(2);
    expect(screen.getByText("Severità:").parentElement?.textContent).toBe("Severità: Critica");

    fireEvent.change(field("Severità"), { target: { value: "bogus" } });
    fireEvent.change(field("Impatto"), { target: { value: "bogus" } });
    expect(screen.getByText("Severità:").parentElement?.textContent).toBe("Severità: ");
    expect(screen.getByText("Impatto:").parentElement?.textContent).toBe("Impatto: ");
  });

  test("without a session nothing is loaded and submit reports the missing session", async () => {
    mocks.getStoredAccessToken.mockReturnValue(null);
    render(<WikiSupportPage />);
    await act(async () => {});
    expect(mocks.getMyWikiRequests).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Registra segnalazione" }));
    expect(await screen.findByText("Sessione non disponibile.")).toBeInTheDocument();
    expect(mocks.createWikiRequestWithArtifacts).not.toHaveBeenCalled();
  });

  test("requires a question before submitting", async () => {
    await renderLoaded([]);
    fireEvent.change(field("Domanda o sintesi problema"), { target: { value: "   " } });
    fireEvent.click(screen.getByRole("button", { name: "Registra segnalazione" }));
    expect(await screen.findByText("Inserisci la domanda o la segnalazione principale.")).toBeInTheDocument();
  });

  test("submits with null optional fields, captured artifacts and an updated summary", async () => {
    const existing = makeRequest({ id: "req-1", user_question: "Vecchia" });
    const other = makeRequest({ id: "req-2", user_question: "Altra" });
    await renderLoaded([existing, other]);
    const pending = deferred<WikiRequest>();
    mocks.createWikiRequestWithArtifacts.mockReturnValue(pending.promise);

    fireEvent.change(field("Domanda o sintesi problema"), { target: { value: "  Nuova domanda  " } });
    fireEvent.click(screen.getByRole("button", { name: "Registra segnalazione" }));
    expect(await screen.findByRole("button", { name: "Registrazione..." })).toBeDisabled();

    await act(async () => {
      pending.resolve(makeRequest({ id: "req-1", user_question: "Nuova domanda" }));
    });
    expect(await screen.findByText("Richiesta registrata correttamente nel supporto Wiki.")).toBeInTheDocument();
    expect(mocks.consumeWikiSupportDraft).toHaveBeenCalledWith(null);
    expect(mocks.captureWikiRequestArtifacts).toHaveBeenCalledTimes(1);
    expect(mocks.createWikiRequestWithArtifacts).toHaveBeenCalledWith(
      "token",
      {
        user_question: "Nuova domanda",
        agent_response: null,
        category: "support_request",
        request_type: "help_request",
        module_key: null,
        page_path: null,
        source_channel: "support_page",
        severity: "medium",
        impact_scope: "single_user",
        conversation_id: null,
        context_article: null,
        desired_outcome: null,
        observed_behavior: null,
        expected_behavior: null,
      },
      { captured: true },
    );
    expect(screen.queryByText("Vecchia")).toBeNull();
    expect(screen.getAllByText("Nuova domanda").length).toBeGreaterThan(0);
    expect(screen.getByText("Altra")).toBeInTheDocument();
    expect(cardValue("Aperte")).toBe("4");
    expect(screen.getByRole("button", { name: "Registra segnalazione" })).not.toBeDisabled();
  });

  test("submits trimmed optional fields with draft artifacts", async () => {
    mocks.useSearchParams.mockReturnValue(
      new URLSearchParams(
        "request_type=access_issue&question=%20Q%20&answer=%20A%20&module_key=%20m%20&page_path=%20p%20&context_article=%20c%20&conversation_id=%20v%20&desired_outcome=%20d%20&observed_behavior=%20o%20&expected_behavior=%20e%20&draft_id=d-9",
      ),
    );
    mocks.consumeWikiSupportDraft.mockReturnValue({ draft: true });
    mocks.createWikiRequestWithArtifacts.mockResolvedValue(makeRequest({ id: "new-1", user_question: "Q" }));
    await renderLoaded([]);
    fireEvent.change(field("Severità"), { target: { value: "high" } });
    fireEvent.change(field("Impatto"), { target: { value: "team" } });
    fireEvent.click(screen.getByRole("button", { name: "Registra segnalazione" }));
    await screen.findByText("Richiesta registrata correttamente nel supporto Wiki.");
    expect(mocks.consumeWikiSupportDraft).toHaveBeenCalledWith("d-9");
    expect(mocks.captureWikiRequestArtifacts).not.toHaveBeenCalled();
    expect(mocks.createWikiRequestWithArtifacts).toHaveBeenCalledWith(
      "token",
      {
        user_question: "Q",
        agent_response: "A",
        category: "support_request",
        request_type: "access_issue",
        module_key: "m",
        page_path: "p",
        source_channel: "support_page",
        severity: "high",
        impact_scope: "team",
        conversation_id: "v",
        context_article: "c",
        desired_outcome: "d",
        observed_behavior: "o",
        expected_behavior: "e",
      },
      { draft: true },
    );
  });

  test("typed context fields feed the context surfaces and the payload", async () => {
    mocks.createWikiRequestWithArtifacts.mockResolvedValue(makeRequest({ id: "new-1", user_question: "Q" }));
    await renderLoaded([]);
    fireEvent.change(field("Domanda o sintesi problema"), { target: { value: "Q" } });
    fireEvent.change(field("Modulo"), { target: { value: "rete" } });
    fireEvent.change(field("Pagina"), { target: { value: "/network" } });
    fireEvent.change(field("Conversation ID"), { target: { value: "c-7" } });
    fireEvent.change(field("Contesto articolo"), { target: { value: "a.md" } });
    fireEvent.change(field("Risposta del Wiki"), { target: { value: "R" } });
    expect(cardValue("Contesto")).toBe("4");
    expect(screen.getByText("4 riferimenti agganciati")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Registra segnalazione" }));
    await screen.findByText("Richiesta registrata correttamente nel supporto Wiki.");
    expect(mocks.createWikiRequestWithArtifacts.mock.calls[0]?.[1]).toMatchObject({
      agent_response: "R",
      module_key: "rete",
      page_path: "/network",
      conversation_id: "c-7",
      context_article: "a.md",
    });
  });

  test("formats an empty update timestamp as n/d", async () => {
    await renderLoaded([makeRequest({ id: "e", user_question: "Vuota", updated_at: "" })]);
    expect(screen.getByText("Modulo catasto · aggiornato n/d")).toBeInTheDocument();
    expect(screen.getByText("Ultimo update n/d")).toBeInTheDocument();
  });

  test("submit errors use the Error message or a fallback", async () => {
    mocks.useSearchParams.mockReturnValue(new URLSearchParams("question=Q"));
    await renderLoaded([]);
    mocks.createWikiRequestWithArtifacts.mockRejectedValueOnce(new Error("Boom invio"));
    fireEvent.click(screen.getByRole("button", { name: "Registra segnalazione" }));
    expect(await screen.findByText("Boom invio")).toBeInTheDocument();
    mocks.createWikiRequestWithArtifacts.mockRejectedValueOnce("plain");
    fireEvent.click(screen.getByRole("button", { name: "Registra segnalazione" }));
    expect(await screen.findByText("Errore registrazione supporto Wiki")).toBeInTheDocument();
  });

  test("a failed load leaves an empty list and a null summary that submit keeps null", async () => {
    mocks.useSearchParams.mockReturnValue(new URLSearchParams("question=Q"));
    mocks.getMyWikiRequests.mockRejectedValue(new Error("down"));
    render(<WikiSupportPage />);
    await waitFor(() => expect(mocks.getMyWikiRequests).toHaveBeenCalled());
    await act(async () => {});
    expect(cardValue("Aperte")).toBe("0");
    expect(cardValue("Aggiornamenti")).toBe("0");
    expect(cardValue("Attese tue")).toBe("0");
    expect(cardValue("Feedback atteso")).toBe("0");

    mocks.createWikiRequestWithArtifacts.mockResolvedValue(makeRequest({ id: "new-1", user_question: "Q creata", status: "resolved" }));
    fireEvent.click(screen.getByRole("button", { name: "Registra segnalazione" }));
    await screen.findByText("Richiesta registrata correttamente nel supporto Wiki.");
    expect(cardValue("Aperte")).toBe("0");

    mocks.updateWikiRequestFeedback.mockResolvedValue(makeRequest({ id: "new-1", user_question: "Q creata", status: "resolved" }));
    fireEvent.click(screen.getByRole("button", { name: "Invia feedback" }));
    await screen.findByText("Feedback registrato. Grazie.");
    expect(cardValue("Feedback atteso")).toBe("0");

    mocks.reopenWikiRequest.mockResolvedValue(makeRequest({ id: "new-1", user_question: "Q creata", status: "new" }));
    fireEvent.click(screen.getByRole("button", { name: "Riapri richiesta" }));
    await screen.findByText("Richiesta riaperta correttamente.");
    expect(cardValue("Aperte")).toBe("0");
  });

  test("renders the recent list with labels, tones, dates and the 8-item cap", async () => {
    const statuses: Array<[WikiRequest["status"], string, string]> = [
      ["new", "Nuova", "border-emerald-200"],
      ["triaged", "Triaged", "border-emerald-200"],
      ["investigating", "In analisi", "border-amber-200"],
      ["waiting_user", "In attesa di te", "border-violet-200"],
      ["planned", "Pianificata", "border-sky-200"],
      ["resolved", "Risolta", "border-green-200"],
      ["duplicate", "Duplicata", "border-gray-200"],
      ["rejected", "Respinta", "border-rose-200"],
    ];
    const items = statuses.map(([status], index) =>
      makeRequest({ id: `s-${index}`, user_question: `Q-${status}`, status, has_unread_update: false }),
    );
    items[1] = { ...items[1], request_type: "custom_type", module_key: null, updated_at: "not-a-date" };
    items.push(makeRequest({ id: "s-hidden", user_question: "Q-hidden" }));
    await renderLoaded(items);

    for (const [status, label, tone] of statuses) {
      const button = screen.getByText(`Q-${status}`).closest("button") as HTMLElement;
      const badge = Array.from(button.querySelectorAll("span")).find((span) => span.textContent === label);
      expect(badge?.className).toContain(tone);
    }
    expect(screen.queryByText("Q-hidden")).toBeNull();
    expect(screen.getByText("custom_type")).toBeInTheDocument();
    expect(screen.getByText("Modulo non indicato · aggiornato not-a-date")).toBeInTheDocument();
    expect(screen.getAllByText(/Modulo catasto · aggiornato \d/).length).toBe(7);
    expect(screen.getByText("0 aggiornamenti da leggere")).toBeInTheDocument();
  });

  test("renders an unknown status label raw with the default tone", async () => {
    const odd = makeRequest({ id: "odd", user_question: "Strana", status: "archived" as WikiRequest["status"] });
    await renderLoaded([odd]);
    const badges = screen.getAllByText("archived");
    expect(badges.length).toBe(2);
    expect(badges[0].className).toContain("border-emerald-200");
    expect(screen.queryByText("Riapri il caso")).toBeNull();
  });

  test("shows the selected request detail and switches selection", async () => {
    const first = makeRequest({
      id: "a",
      user_question: "Prima",
      status: "planned",
      resolution_message: "Risolto con patch",
      admin_notes: "Nota admin",
      last_admin_update_at: "bad-date",
      user_feedback_rating: "not_helpful",
      user_feedback_notes: "Non va",
      user_feedback_submitted_at: "also-bad",
    });
    const second = makeRequest({ id: "b", user_question: "Seconda", status: "triaged", request_type: "bug_report" });
    await renderLoaded([first, second]);

    expect(screen.getByText("Risolto con patch")).toBeInTheDocument();
    expect(screen.getByText("Nota admin")).toBeInTheDocument();
    expect(screen.getByText("Ultimo update bad-date")).toBeInTheDocument();
    expect(screen.getByText("Ultimo feedback: also-bad")).toBeInTheDocument();
    expect((screen.getByPlaceholderText("Cosa ti è stato utile o cosa manca ancora?") as HTMLTextAreaElement).value).toBe("Non va");
    expect(screen.getByRole("button", { name: "Non risolto / incompleto" }).className).toContain("border-rose-300");
    expect(screen.getByRole("button", { name: "Utile / risolto" }).className).toContain("border-gray-200");
    expect(screen.getByText("Riapri il caso")).toBeInTheDocument();
    expect(screen.getByText("Prima").closest("button")?.className).toContain("border-[#1D4E35]");

    fireEvent.click(screen.getByText("Seconda").closest("button") as HTMLElement);
    await waitFor(() => expect(screen.getByText("Nessuna nota admin disponibile al momento.")).toBeInTheDocument());
    expect(screen.queryByText("Risolto con patch")).toBeNull();
    expect(screen.getByText("Nessun feedback inviato.")).toBeInTheDocument();
    expect(screen.getByText(/^Ultimo update \d/)).toBeInTheDocument();
    expect((screen.getByPlaceholderText("Cosa ti è stato utile o cosa manca ancora?") as HTMLTextAreaElement).value).toBe("");
    expect(screen.getByRole("button", { name: "Utile / risolto" }).className).toContain("border-emerald-300");
    expect(screen.queryByText("Riapri il caso")).toBeNull();
    expect(screen.getByText("Seconda").closest("button")?.className).toContain("border-[#1D4E35]");

    fireEvent.click(screen.getByRole("button", { name: "Non risolto / incompleto" }));
    expect(screen.getByRole("button", { name: "Non risolto / incompleto" }).className).toContain("border-rose-300");
    fireEvent.click(screen.getByRole("button", { name: "Utile / risolto" }));
    expect(screen.getByRole("button", { name: "Utile / risolto" }).className).toContain("border-emerald-300");
  });

  test.each(["resolved", "duplicate", "rejected", "planned"] as const)("shows the reopen form for %s", async (status) => {
    await renderLoaded([makeRequest({ status })]);
    expect(screen.getByText("Riapri il caso")).toBeInTheDocument();
  });

  test.each(["new", "triaged", "investigating", "waiting_user"] as const)("hides the reopen form for %s", async (status) => {
    await renderLoaded([makeRequest({ status })]);
    expect(screen.queryByText("Riapri il caso")).toBeNull();
  });

  test("marks the selected unread request as viewed", async () => {
    const unread = makeRequest({ id: "u", user_question: "Non letta", has_unread_update: true });
    const other = makeRequest({ id: "o", user_question: "Altra", has_unread_update: true });
    mocks.markWikiRequestViewed.mockResolvedValue({ ...unread, has_unread_update: false });
    await renderLoaded([unread, other]);
    await waitFor(() => expect(mocks.markWikiRequestViewed).toHaveBeenCalledWith("token", "u"));
    await waitFor(() => expect(screen.getByText("1 aggiornamenti da leggere")).toBeInTheDocument());
    expect(screen.getAllByText("Nuovo aggiornamento")).toHaveLength(1);
  });

  test("ignores a failing viewed marker and a missing token while syncing", async () => {
    mocks.markWikiRequestViewed.mockRejectedValueOnce(new Error("nope"));
    await renderLoaded([makeRequest({ id: "u", has_unread_update: true })]);
    await waitFor(() => expect(mocks.markWikiRequestViewed).toHaveBeenCalledTimes(1));
    expect(screen.getByText("1 aggiornamenti da leggere")).toBeInTheDocument();
  });

  test("skips the viewed marker when the session disappears", async () => {
    mocks.getStoredAccessToken.mockReturnValueOnce("token").mockReturnValue(null);
    await renderLoaded([makeRequest({ id: "u", has_unread_update: true })]);
    await act(async () => {});
    expect(mocks.markWikiRequestViewed).not.toHaveBeenCalled();
  });

  test("submits feedback and decrements the pending counter only once", async () => {
    const resolved = makeRequest({ id: "r", user_question: "Risolta", status: "resolved" });
    const other = makeRequest({ id: "x", user_question: "Altra" });
    await renderLoaded([resolved, other], makeSummary({ resolved_feedback_pending: 1 }));
    const pending = deferred<WikiRequest>();
    mocks.updateWikiRequestFeedback.mockReturnValue(pending.promise);

    fireEvent.click(screen.getByRole("button", { name: "Non risolto / incompleto" }));
    fireEvent.click(screen.getByRole("button", { name: "Invia feedback" }));
    expect(await screen.findByRole("button", { name: "Invio..." })).toBeDisabled();
    await act(async () => {
      pending.resolve(makeRequest({ id: "r", user_question: "Risolta", status: "resolved", user_feedback_submitted_at: "2026-06-11T10:00:00Z" }));
    });
    expect(await screen.findByText("Feedback registrato. Grazie.")).toBeInTheDocument();
    expect(mocks.updateWikiRequestFeedback).toHaveBeenCalledWith("token", "r", { rating: "not_helpful", notes: null });
    expect(cardValue("Feedback atteso")).toBe("0");

    mocks.updateWikiRequestFeedback.mockResolvedValue(makeRequest({ id: "r", user_question: "Risolta", status: "resolved", user_feedback_submitted_at: "2026-06-11T10:00:00Z" }));
    // The updated request has no stored rating, so the selection effect resets it to "helpful".
    expect(screen.getByRole("button", { name: "Utile / risolto" }).className).toContain("border-emerald-300");
    fireEvent.change(screen.getByPlaceholderText("Cosa ti è stato utile o cosa manca ancora?"), { target: { value: "  bene  " } });
    fireEvent.click(screen.getByRole("button", { name: "Invia feedback" }));
    await waitFor(() => expect(mocks.updateWikiRequestFeedback).toHaveBeenLastCalledWith("token", "r", { rating: "helpful", notes: "bene" }));
    expect(cardValue("Feedback atteso")).toBe("0");
  });

  test("feedback reports missing session and errors", async () => {
    await renderLoaded([makeRequest()]);
    mocks.getStoredAccessToken.mockReturnValue(null);
    fireEvent.click(screen.getByRole("button", { name: "Invia feedback" }));
    expect(await screen.findByText("Sessione non disponibile.")).toBeInTheDocument();
    mocks.getStoredAccessToken.mockReturnValue("token");
    mocks.updateWikiRequestFeedback.mockRejectedValueOnce(new Error("Feedback ko"));
    fireEvent.click(screen.getByRole("button", { name: "Invia feedback" }));
    expect(await screen.findByText("Feedback ko")).toBeInTheDocument();
    mocks.updateWikiRequestFeedback.mockRejectedValueOnce(42);
    fireEvent.click(screen.getByRole("button", { name: "Invia feedback" }));
    expect(await screen.findByText("Errore invio feedback")).toBeInTheDocument();
  });

  test("reopens a resolved unread request without feedback and updates the summary", async () => {
    const resolved = makeRequest({ id: "r", user_question: "Risolta", status: "resolved", has_unread_update: true });
    const other = makeRequest({ id: "x", user_question: "Altra" });
    mocks.markWikiRequestViewed.mockReturnValue(new Promise(() => {}));
    await renderLoaded([resolved, other], makeSummary({ open_requests: 2, unread_updates: 1, resolved_feedback_pending: 3 }));
    const pending = deferred<WikiRequest>();
    mocks.reopenWikiRequest.mockReturnValue(pending.promise);

    fireEvent.change(screen.getByPlaceholderText("Spiega perché vuoi riaprire la richiesta."), { target: { value: "  ancora rotto  " } });
    fireEvent.click(screen.getByRole("button", { name: "Riapri richiesta" }));
    expect(await screen.findByRole("button", { name: "Riapertura..." })).toBeDisabled();
    await act(async () => {
      pending.resolve(makeRequest({ id: "r", user_question: "Risolta", status: "new" }));
    });
    expect(await screen.findByText("Richiesta riaperta correttamente.")).toBeInTheDocument();
    expect(mocks.reopenWikiRequest).toHaveBeenCalledWith("token", "r", { reason: "ancora rotto" });
    expect(cardValue("Aperte")).toBe("3");
    expect(cardValue("Aggiornamenti")).toBe("0");
    expect(cardValue("Feedback atteso")).toBe("2");
    expect((screen.queryByPlaceholderText("Spiega perché vuoi riaprire la richiesta.") as HTMLTextAreaElement | null)).toBeNull();
  });

  test("reopening a resolved request with feedback keeps the pending counter", async () => {
    await renderLoaded(
      [makeRequest({ id: "r", status: "resolved", user_feedback_submitted_at: "2026-06-11T10:00:00Z" })],
      makeSummary({ open_requests: 0, unread_updates: 0, resolved_feedback_pending: 0 }),
    );
    mocks.reopenWikiRequest.mockResolvedValue(makeRequest({ id: "r", status: "resolved", user_feedback_submitted_at: "2026-06-11T10:00:00Z" }));
    fireEvent.click(screen.getByRole("button", { name: "Riapri richiesta" }));
    await screen.findByText("Richiesta riaperta correttamente.");
    expect(mocks.reopenWikiRequest).toHaveBeenCalledWith("token", "r", { reason: null });
    expect(cardValue("Aperte")).toBe("1");
    expect(cardValue("Aggiornamenti")).toBe("0");
    expect(cardValue("Feedback atteso")).toBe("0");
  });

  test.each([
    ["duplicate", "1"],
    ["rejected", "1"],
    ["planned", "0"],
  ] as const)("reopening a %s request updates open requests to %s", async (status, expectedOpen) => {
    await renderLoaded([makeRequest({ id: "r", status })], makeSummary({ open_requests: 0, unread_updates: 0, resolved_feedback_pending: 4 }));
    mocks.reopenWikiRequest.mockResolvedValue(makeRequest({ id: "r", status }));
    fireEvent.click(screen.getByRole("button", { name: "Riapri richiesta" }));
    await screen.findByText("Richiesta riaperta correttamente.");
    expect(cardValue("Aperte")).toBe(expectedOpen);
    expect(cardValue("Feedback atteso")).toBe("4");
  });

  test("reopen reports missing session and errors", async () => {
    await renderLoaded([makeRequest({ status: "resolved" })]);
    mocks.getStoredAccessToken.mockReturnValue(null);
    fireEvent.click(screen.getByRole("button", { name: "Riapri richiesta" }));
    expect(await screen.findByText("Sessione non disponibile.")).toBeInTheDocument();
    mocks.getStoredAccessToken.mockReturnValue("token");
    mocks.reopenWikiRequest.mockRejectedValueOnce(new Error("Reopen ko"));
    fireEvent.click(screen.getByRole("button", { name: "Riapri richiesta" }));
    expect(await screen.findByText("Reopen ko")).toBeInTheDocument();
    mocks.reopenWikiRequest.mockRejectedValueOnce(null);
    fireEvent.click(screen.getByRole("button", { name: "Riapri richiesta" }));
    expect(await screen.findByText("Errore riapertura richiesta")).toBeInTheDocument();
  });

  test("keeps a selection made before the initial load and falls back to the first loaded item", async () => {
    mocks.useSearchParams.mockReturnValue(new URLSearchParams("question=Prima%20del%20load"));
    const load = deferred<WikiRequest[]>();
    mocks.getMyWikiRequests.mockReturnValue(load.promise);
    mocks.createWikiRequestWithArtifacts.mockResolvedValue(makeRequest({ id: "created", user_question: "Creata" }));
    render(<WikiSupportPage />);
    await waitFor(() => expect(field("Domanda o sintesi problema").value).toBe("Prima del load"));

    fireEvent.click(screen.getByRole("button", { name: "Registra segnalazione" }));
    await screen.findByText("Richiesta registrata correttamente nel supporto Wiki.");
    expect(screen.getAllByText("Creata").length).toBeGreaterThan(0);

    await act(async () => {
      load.resolve([makeRequest({ id: "loaded", user_question: "Caricata", admin_notes: "Nota caricata" })]);
    });
    expect(await screen.findByText("Nota caricata")).toBeInTheDocument();
    expect(screen.queryByText("Creata")).toBeNull();
    expect(screen.getByText("Caricata").closest("button")?.className).toContain("border-[#1D4E35]");
  });
});
