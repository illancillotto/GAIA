import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { WikiPage } from "@/features/wiki/WikiPage";
import type { WikiArticleGroup, WikiChatMessage, WikiChatResponsePhase } from "@/features/wiki/types";

const mocks = vi.hoisted(() => ({
  createWikiRequestWithArtifacts: vi.fn(),
  getMyWikiRequests: vi.fn(),
  getWikiArticles: vi.fn(),
  getStoredAccessToken: vi.fn(),
  captureWikiRequestArtifacts: vi.fn(),
  prepareWikiSupportHref: vi.fn(),
  useSearchParams: vi.fn(),
  useWikiChat: vi.fn(),
  sendMessage: vi.fn(),
  loadConversation: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ getStoredAccessToken: mocks.getStoredAccessToken }));

vi.mock("@/lib/api", () => ({
  createWikiRequestWithArtifacts: mocks.createWikiRequestWithArtifacts,
  getMyWikiRequests: mocks.getMyWikiRequests,
  getWikiArticles: mocks.getWikiArticles,
}));

vi.mock("next/navigation", () => ({ useSearchParams: mocks.useSearchParams }));

vi.mock("@/features/wiki/request-support", async () => {
  const actual = await vi.importActual<typeof import("@/features/wiki/request-support")>("@/features/wiki/request-support");
  return {
    ...actual,
    captureWikiRequestArtifacts: mocks.captureWikiRequestArtifacts,
    prepareWikiSupportHref: mocks.prepareWikiSupportHref,
  };
});

vi.mock("@/features/wiki/useWikiChat", () => ({ useWikiChat: mocks.useWikiChat }));

const ALPHA = "domain-docs/wiki/docs/ALPHA_guide.md";
const BETA = "domain-docs/wiki/docs/beta-notes.txt";

const articles: WikiArticleGroup[] = [
  {
    source_file: ALPHA,
    chunks: [
      { source_file: ALPHA, section_title: "Intro alpha", excerpt: "Testo alpha" },
      { source_file: ALPHA, section_title: "", excerpt: "Senza titolo" },
    ],
  } as WikiArticleGroup,
  { source_file: BETA, chunks: [{ source_file: BETA, section_title: "Intro beta", excerpt: "Testo beta" }] } as WikiArticleGroup,
];

const deniedAnswer: WikiChatMessage = {
  id: "assistant-1",
  role: "assistant",
  content: "Risposta non trovata",
  found: false,
  timestamp: new Date(0),
};

type ChatState = {
  messages: WikiChatMessage[];
  conversationId: string | null;
  conversations: Array<{ id: string; title: string; message_count: number; context_article?: string | null }>;
  loading: boolean;
  responsePhase: WikiChatResponsePhase;
  timeToFirstChunkMs: number | null;
  error: string | null;
};

function chatState(overrides: Partial<ChatState> = {}): ChatState {
  return {
    messages: [deniedAnswer],
    conversationId: "conv-1",
    conversations: [],
    loading: false,
    responsePhase: "idle",
    timeToFirstChunkMs: null,
    error: null,
    ...overrides,
  };
}

function useChat(state: ChatState) {
  mocks.useWikiChat.mockImplementation(() => ({
    ...state,
    sendMessage: mocks.sendMessage,
    loadConversation: mocks.loadConversation,
  }));
}

async function renderLoaded(expectedDocs = articles.length) {
  render(<WikiPage />);
  await waitFor(() => expect(screen.queryByText("Caricamento...")).not.toBeInTheDocument());
  await waitFor(() => expect(screen.getByText(`${expectedDocs} documenti`)).toBeInTheDocument());
  await act(async () => {
    await Promise.resolve();
  });
}

const originalLocation = window.location;

describe("WikiPage characterization (R398)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getStoredAccessToken.mockReturnValue("token");
    mocks.getWikiArticles.mockResolvedValue(articles);
    mocks.getMyWikiRequests.mockResolvedValue([]);
    mocks.captureWikiRequestArtifacts.mockResolvedValue({});
    mocks.prepareWikiSupportHref.mockResolvedValue("/wiki/support?draft_id=abc");
    mocks.createWikiRequestWithArtifacts.mockResolvedValue({
      id: "req-new",
      request_type: "help_request",
      status: "new",
      module_key: null,
      user_question: "Nuova domanda",
    });
    mocks.useSearchParams.mockReturnValue(new URLSearchParams());
    mocks.sendMessage.mockResolvedValue(undefined);
    mocks.loadConversation.mockResolvedValue(undefined);
    useChat(chatState());
  });

  afterEach(() => {
    Object.defineProperty(window, "location", { configurable: true, value: originalLocation });
  });

  test("shows the loading state and then the first indexed document", async () => {
    let resolveArticles: (value: WikiArticleGroup[]) => void = () => undefined;
    mocks.getWikiArticles.mockReturnValue(new Promise((resolve) => (resolveArticles = resolve)));
    render(<WikiPage />);

    expect(screen.getByText("Caricamento...")).toBeInTheDocument();
    expect(screen.queryByText("Nessun articolo indicizzato.")).not.toBeInTheDocument();
    expect(screen.queryByText("Nessun documento corrisponde al filtro corrente.")).not.toBeInTheDocument();
    expect(screen.getByText("Seleziona un documento dall'indice per vedere il contenuto.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Documento" })).toBeInTheDocument();

    await act(async () => resolveArticles(articles));
    await waitFor(() => expect(screen.queryByText("Caricamento...")).not.toBeInTheDocument());
    await waitFor(() => expect(mocks.getMyWikiRequests).toHaveBeenCalledWith("token"));

    expect(screen.getByText("2 documenti")).toBeInTheDocument();
    expect(screen.getByText("2 di 2 documenti visibili")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "ALPHA_guide" })).toBeInTheDocument();
    expect(screen.getByText("Intro alpha")).toBeInTheDocument();
    expect(screen.getByText("Senza titolo")).toBeInTheDocument();
    expect(screen.getByText("2 estratti")).toBeInTheDocument();
    expect(screen.getByText("1 estratti")).toBeInTheDocument();
    expect(screen.getByTitle(ALPHA)).toHaveClass("bg-[#1D4E35]");
    expect(screen.getByTitle(BETA)).toHaveClass("bg-white");
    expect(screen.queryByText("Nessun articolo indicizzato.")).not.toBeInTheDocument();
    expect(screen.queryByText("Nessun documento corrisponde al filtro corrente.")).not.toBeInTheDocument();
    expect(mocks.useWikiChat).toHaveBeenLastCalledWith(undefined, null);
  });

  test("shows only the empty-index message when no article is indexed", async () => {
    mocks.getWikiArticles.mockResolvedValue([]);
    await renderLoaded(0);

    expect(screen.getByText("Nessun articolo indicizzato.")).toBeInTheDocument();
    expect(screen.getByText("make wiki-index")).toBeInTheDocument();
    expect(screen.queryByText("Nessun documento corrisponde al filtro corrente.")).not.toBeInTheDocument();
    expect(screen.getByText("0 di 0 documenti visibili")).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText("Filtra documenti..."), { target: { value: "zzz" } });
    expect(screen.getByText("Nessun articolo indicizzato.")).toBeInTheDocument();
    expect(screen.queryByText("Nessun documento corrisponde al filtro corrente.")).not.toBeInTheDocument();
  });

  test("returns no articles without a token and skips the requests fetch", async () => {
    mocks.getStoredAccessToken.mockReturnValue(null);
    await renderLoaded(0);

    expect(mocks.getWikiArticles).not.toHaveBeenCalled();
    expect(mocks.getMyWikiRequests).not.toHaveBeenCalled();
    expect(screen.getByText("Nessun articolo indicizzato.")).toBeInTheDocument();
    expect(screen.getByText("Nessuna richiesta registrata dal tuo account.")).toBeInTheDocument();
  });

  test("filters documents by label or path and re-selects the first visible one", async () => {
    await renderLoaded();
    const filter = screen.getByPlaceholderText("Filtra documenti...");

    fireEvent.change(filter, { target: { value: "  BETA-NOTES " } });
    await waitFor(() => expect(screen.getByRole("heading", { level: 2, name: "beta-notes" })).toBeInTheDocument());
    expect(screen.getByText("1 di 2 documenti visibili")).toBeInTheDocument();
    expect(screen.queryByTitle(ALPHA)).not.toBeInTheDocument();

    fireEvent.change(filter, { target: { value: ".txt" } });
    expect(screen.getByText("1 di 2 documenti visibili")).toBeInTheDocument();

    fireEvent.change(filter, { target: { value: "nessuna-corrispondenza" } });
    expect(screen.getByText("Nessun documento corrisponde al filtro corrente.")).toBeInTheDocument();
    expect(screen.queryByText("Nessun articolo indicizzato.")).not.toBeInTheDocument();
    expect(screen.getByText("0 di 2 documenti visibili")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "beta-notes" })).toBeInTheDocument();

    fireEvent.change(filter, { target: { value: "" } });
    fireEvent.click(screen.getByTitle(ALPHA));
    expect(screen.getByRole("heading", { level: 2, name: "ALPHA_guide" })).toBeInTheDocument();
  });

  test("passes the selected article to the chat only in article scope", async () => {
    await renderLoaded();
    expect(screen.getByText("Ricerca su documentazione e codice indicizzati.")).toBeInTheDocument();
    expect(screen.queryByText(/Contesto:/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Documento selezionato" }));
    expect(mocks.useWikiChat).toHaveBeenLastCalledWith(ALPHA, null);
    expect(screen.getByText(`Contesto: ${ALPHA}`)).toBeInTheDocument();
    expect(screen.queryByText("Ricerca su documentazione e codice indicizzati.")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Intera codebase" }));
    expect(mocks.useWikiChat).toHaveBeenLastCalledWith(undefined, null);
  });

  test("quick request in codebase scope records a request without context article", async () => {
    mocks.getMyWikiRequests.mockResolvedValue([
      { id: "req-old", request_type: "bug_report", status: "open", module_key: "catasto", user_question: "Vecchia" },
    ]);
    await renderLoaded();
    await waitFor(() => expect(screen.getByText("Vecchia")).toBeInTheDocument());
    expect(screen.getByText("catasto")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Chiedi supporto" }));
    await waitFor(() => expect(screen.getByText("Segnalazione registrata nel supporto Wiki.")).toBeInTheDocument());

    expect(mocks.createWikiRequestWithArtifacts).toHaveBeenCalledWith(
      "token",
      expect.objectContaining({
        agent_response: "Risposta non trovata",
        source_channel: "wiki_page",
        page_path: "/wiki",
        conversation_id: "conv-1",
        context_article: null,
        request_type: "help_request",
      }),
      {},
    );
    expect(screen.getByText("Nuova domanda")).toBeInTheDocument();
    expect(screen.getByText("Vecchia")).toBeInTheDocument();
  });

  test("quick request in article scope carries the selected article", async () => {
    await renderLoaded();
    fireEvent.click(screen.getByRole("button", { name: "Documento selezionato" }));
    fireEvent.click(screen.getByRole("button", { name: "Segnala problema" }));

    await waitFor(() => expect(mocks.createWikiRequestWithArtifacts).toHaveBeenCalledTimes(1));
    expect(mocks.createWikiRequestWithArtifacts.mock.calls[0][1]).toEqual(
      expect.objectContaining({ context_article: ALPHA, request_type: "bug_report", source_channel: "wiki_page" }),
    );
    await waitFor(() => expect(screen.getByText("Segnalazione registrata nel supporto Wiki.")).toBeInTheDocument());
  });

  test("quick request without token is a no-op", async () => {
    await renderLoaded();
    mocks.getStoredAccessToken.mockReturnValue(null);
    fireEvent.click(screen.getByRole("button", { name: "Richiedi funzionalità" }));
    await act(async () => {
      await Promise.resolve();
    });

    expect(mocks.captureWikiRequestArtifacts).not.toHaveBeenCalled();
    expect(mocks.createWikiRequestWithArtifacts).not.toHaveBeenCalled();
    expect(screen.queryByText("Segnalazione registrata nel supporto Wiki.")).not.toBeInTheDocument();
  });

  test("open support prepares the draft for both scopes and navigates", async () => {
    const location = { href: "/wiki" };
    Object.defineProperty(window, "location", { configurable: true, value: location });
    await renderLoaded();

    fireEvent.click(screen.getByRole("button", { name: "Apri supporto completo" }));
    await waitFor(() => expect(location.href).toBe("/wiki/support?draft_id=abc"));
    expect(mocks.prepareWikiSupportHref).toHaveBeenLastCalledWith({
      intent: "help_request",
      pathname: "/wiki",
      contextArticle: undefined,
      conversationId: "conv-1",
      messages: [deniedAnswer],
      assistantAnswer: "Risposta non trovata",
    });

    fireEvent.click(screen.getByRole("button", { name: "Documento selezionato" }));
    fireEvent.click(screen.getByRole("button", { name: "Apri supporto completo" }));
    await waitFor(() => expect(mocks.prepareWikiSupportHref).toHaveBeenCalledTimes(2));
    expect(mocks.prepareWikiSupportHref).toHaveBeenLastCalledWith({
      intent: "help_request",
      pathname: "/wiki",
      contextArticle: ALPHA,
      conversationId: "conv-1",
      messages: [deniedAnswer],
      assistantAnswer: "Risposta non trovata",
    });
  });

  test("renders conversations, support link and loads a thread", async () => {
    useChat(
      chatState({
        conversations: [
          { id: "conv-1", title: "Thread attivo", message_count: 3, context_article: ALPHA },
          { id: "conv-2", title: "Altro thread", message_count: 4, context_article: null },
        ],
      }),
    );
    await renderLoaded();

    expect(screen.getByText("2 thread")).toBeInTheDocument();
    expect(screen.getByText("3 messaggi · ALPHA_guide")).toBeInTheDocument();
    expect(screen.getByText("4 messaggi")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Apri pagina supporto" })).toHaveAttribute(
      "href",
      "/wiki/support?conversation_id=conv-1",
    );
    expect(screen.getByRole("button", { name: /Thread attivo/ })).toHaveClass("border-[#1D4E35]");

    fireEvent.click(screen.getByRole("button", { name: /Altro thread/ }));
    expect(mocks.loadConversation).toHaveBeenCalledWith("conv-2");
  });

  test("renders streaming state, sources, evidences and error without conversation", async () => {
    useChat(
      chatState({
        conversationId: null,
        messages: [
          { id: "user-1", role: "user", content: "Domanda utente", timestamp: new Date(0) },
          {
            id: "assistant-2",
            role: "assistant",
            content: "Risposta trovata",
            found: true,
            mode: "docs_only",
            sources: [{ source_file: ALPHA, section_title: "Intro alpha", excerpt: "x" } as never],
            evidences: [{ type: "docs", label: "Prova documentale", source_key: "doc-key" }],
            timestamp: new Date(0),
          },
        ],
        loading: true,
        responsePhase: "streaming",
        timeToFirstChunkMs: 42,
        error: "Errore chat",
      }),
    );
    await renderLoaded();

    expect(screen.getByText("ALPHA_guide.md")).toBeInTheDocument();
    expect(screen.getByText("Prova documentale")).toBeInTheDocument();
    expect(screen.getByText("Sto componendo la risposta")).toBeInTheDocument();
    expect(screen.getByText("Primo chunk: 42 ms")).toBeInTheDocument();
    expect(screen.getByText("Errore chat")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Chiedi supporto" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Apri pagina supporto" })).toHaveAttribute("href", "/wiki/support");
    expect(screen.getByPlaceholderText("Domanda...")).toBeDisabled();
  });

  test.each([
    ["routing", "Sto instradando la richiesta"],
    ["retrieving_docs", "Sto cercando nella documentazione"],
    ["retrieving_live_data", "Sto verificando dati e logiche live"],
  ] as const)("labels the %s phase", async (phase, label) => {
    useChat(chatState({ messages: [], loading: true, responsePhase: phase }));
    await renderLoaded();
    expect(screen.getByText(label)).toBeInTheDocument();
    expect(screen.getByText("Fai una domanda su questo documento o su GAIA in generale.")).toBeInTheDocument();
  });

  test("shows only the pending dots while loading in the idle phase", async () => {
    useChat(chatState({ messages: [], loading: true, responsePhase: "idle" }));
    await renderLoaded();
    const dots = screen.getByText("...");
    expect(dots.parentElement?.querySelectorAll("p")).toHaveLength(0);
  });

  test("labels documents from paths without folders or known extensions", async () => {
    mocks.getWikiArticles.mockResolvedValue([{ source_file: "README.MD", chunks: [] }, { source_file: "a/b/notes.pdf", chunks: [] }]);
    await renderLoaded();
    expect(screen.getByRole("heading", { level: 2, name: "README" })).toBeInTheDocument();
    expect(screen.getByText("notes.pdf")).toBeInTheDocument();
  });

  test("submits trimmed questions and ignores blank ones", async () => {
    await renderLoaded();
    const input = screen.getByPlaceholderText("Domanda...");
    const form = input.closest("form") as HTMLFormElement;

    fireEvent.change(input, { target: { value: "   " } });
    fireEvent.submit(form);
    expect(mocks.sendMessage).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "  Come funziona?  " } });
    fireEvent.submit(form);
    expect(mocks.sendMessage).toHaveBeenCalledWith("Come funziona?");
    expect(input).toHaveValue("");
  });

  test("auto-asks the q search param once in codebase scope", async () => {
    mocks.useSearchParams.mockReturnValue(new URLSearchParams("q=%20Dove%20sono%3F%20&conversation=conv-9"));
    const state = chatState();
    mocks.useWikiChat.mockImplementation(() => ({
      ...state,
      sendMessage: (question: string) => mocks.sendMessage(question),
      loadConversation: mocks.loadConversation,
    }));
    await renderLoaded();

    expect(mocks.useWikiChat).toHaveBeenLastCalledWith(undefined, "conv-9");
    expect(mocks.sendMessage).toHaveBeenCalledTimes(1);
    expect(mocks.sendMessage).toHaveBeenCalledWith("Dove sono?");

    fireEvent.click(screen.getByRole("button", { name: "Documento selezionato" }));
    await waitFor(() => expect(mocks.useWikiChat).toHaveBeenLastCalledWith(undefined, "conv-9"));
    expect(mocks.sendMessage).toHaveBeenCalledTimes(1);
  });

  test("keeps the requests panel empty when loading requests fails", async () => {
    mocks.getMyWikiRequests.mockRejectedValue(new Error("boom"));
    await renderLoaded();
    await waitFor(() => expect(mocks.getMyWikiRequests).toHaveBeenCalledTimes(1));
    expect(screen.getByText("Nessuna richiesta registrata dal tuo account.")).toBeInTheDocument();
  });
});
