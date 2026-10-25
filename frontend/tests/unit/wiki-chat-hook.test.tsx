import { act, renderHook, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { parseWikiStreamEventBlock, useWikiChat } from "@/features/wiki/useWikiChat";

const mocks = vi.hoisted(() => ({
  clearStoredAccessToken: vi.fn(),
  getStoredAccessToken: vi.fn(),
  getApiBaseUrl: vi.fn(),
  getWikiConversationDetail: vi.fn(),
  getWikiConversations: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  clearStoredAccessToken: mocks.clearStoredAccessToken,
  getStoredAccessToken: mocks.getStoredAccessToken,
}));

vi.mock("@/lib/api", () => ({
  getApiBaseUrl: mocks.getApiBaseUrl,
  getWikiConversationDetail: mocks.getWikiConversationDetail,
  getWikiConversations: mocks.getWikiConversations,
}));

const encoder = new TextEncoder();

function sseResponse(events: string[]) {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const event of events) {
        controller.enqueue(encoder.encode(event));
      }
      controller.close();
    },
  });
  return { ok: true, status: 200, body, json: async () => ({}) };
}

function controlledStream() {
  let streamController: ReadableStreamDefaultController<Uint8Array> | null = null;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      streamController = controller;
    },
  });
  return {
    response: { ok: true, status: 200, body, json: async () => ({}) },
    push(event: string) {
      streamController?.enqueue(encoder.encode(event));
    },
    close() {
      streamController?.close();
    },
  };
}

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function event(name: string, data: Record<string, unknown>): string {
  return `event: ${name}\ndata: ${JSON.stringify({ event: name, data })}\n\n`;
}

type FetchHandler = (url: string, init: RequestInit) => unknown;

function stubFetch(handlers: Record<string, FetchHandler | FetchHandler[]>) {
  const counters: Record<string, number> = {};
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init: RequestInit) => {
    const url = String(input);
    const handler = handlers[url];
    if (!handler) {
      throw new Error(`Unexpected fetch: ${url}`);
    }
    if (Array.isArray(handler)) {
      const index = counters[url] ?? 0;
      counters[url] = index + 1;
      return handler[index](url, init);
    }
    return handler(url, init);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function assistant(result: { current: ReturnType<typeof useWikiChat> }) {
  return result.current.messages.find((message) => message.role === "assistant");
}

describe("parseWikiStreamEventBlock", () => {
  test("returns null for empty blocks", () => {
    expect(parseWikiStreamEventBlock("  \n ")).toBeNull();
  });

  test("returns null when no data line is present", () => {
    expect(parseWikiStreamEventBlock(": ping\nevent: delta")).toBeNull();
  });

  test("ignores unknown events and extra fields without an envelope", () => {
    expect(parseWikiStreamEventBlock('event: unknown\nid: 7\ndata: {"text":"x"}')).toBeNull();
    expect(parseWikiStreamEventBlock('data: {"event":"other","data":{}}')).toBeNull();
  });

  test("wraps a bare payload with the declared event", () => {
    expect(parseWikiStreamEventBlock('event: delta\r\ndata: {"text":"ciao"}')).toEqual({
      event: "delta",
      data: { text: "ciao" },
    });
    expect(parseWikiStreamEventBlock("event: done\ndata: null")).toEqual({ event: "done", data: null });
  });
});

describe("useWikiChat hook", () => {
  beforeEach(() => {
    window.history.replaceState({}, "", "/catasto/particelle");
    mocks.clearStoredAccessToken.mockReset();
    mocks.getStoredAccessToken.mockReset().mockReturnValue("token");
    mocks.getApiBaseUrl.mockReset().mockReturnValue("/api");
    mocks.getWikiConversationDetail.mockReset();
    mocks.getWikiConversations.mockReset().mockResolvedValue([]);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  test("renders on the server without window", () => {
    function ServerHarness() {
      const { responsePhase, loading } = useWikiChat();
      return <span>{`${responsePhase}:${String(loading)}`}</span>;
    }
    vi.stubGlobal("window", undefined);
    expect(renderToString(<ServerHarness />)).toContain("idle:false");
  });

  test("loads conversations with default and explicit filters", async () => {
    const summary = { id: "c-1", title: "Uno" };
    mocks.getWikiConversations.mockResolvedValue([summary]);
    const { result } = renderHook(() => useWikiChat());

    await waitFor(() => expect(result.current.conversations).toEqual([summary]));
    expect(mocks.getWikiConversations).toHaveBeenCalledWith("token", {
      limit: 30,
      search: null,
      createdBy: null,
      contextArticle: null,
    });

    await act(async () => {
      await result.current.reloadConversations({ limit: 5, search: "q", created_by: "me", context_article: "art.md" });
    });
    expect(mocks.getWikiConversations).toHaveBeenLastCalledWith("token", {
      limit: 5,
      search: "q",
      createdBy: "me",
      contextArticle: "art.md",
    });
  });

  test("reports conversation loading errors", async () => {
    mocks.getStoredAccessToken.mockReturnValue(null);
    const { result } = renderHook(() => useWikiChat());
    await waitFor(() => expect(result.current.error).toBe("Sessione non disponibile."));

    mocks.getStoredAccessToken.mockReturnValue("token");
    mocks.getWikiConversations.mockRejectedValue("boom");
    await act(async () => {
      await result.current.reloadConversations();
    });
    expect(result.current.error).toBe("Errore caricamento conversazioni Wiki");
  });

  test("loads the initial conversation and maps messages", async () => {
    mocks.getWikiConversationDetail.mockResolvedValue({
      id: "conv-9",
      messages: [
        {
          id: "m-1",
          role: "user",
          content: "Domanda",
          sources: [],
          evidences: [],
          tool_calls: [],
          mode: null,
          found: null,
          created_at: "2026-10-01T10:00:00Z",
        },
        {
          id: "m-2",
          role: "assistant",
          content: "Risposta",
          sources: [],
          evidences: [],
          tool_calls: [],
          mode: "docs_only",
          found: true,
          created_at: "2026-10-01T10:00:05Z",
        },
      ],
    });
    const { result } = renderHook(() => useWikiChat("art.md", "conv-9"));

    await waitFor(() => expect(result.current.messages).toHaveLength(2));
    expect(mocks.getWikiConversationDetail).toHaveBeenCalledWith("token", "conv-9");
    expect(result.current.conversationId).toBe("conv-9");
    expect(result.current.messages[0]).toMatchObject({ id: "m-1", mode: undefined, found: undefined });
    expect(result.current.messages[1]).toMatchObject({ id: "m-2", mode: "docs_only", found: true });
    expect(result.current.messages[1].timestamp).toEqual(new Date("2026-10-01T10:00:05Z"));
    expect(result.current.loading).toBe(false);
  });

  test("reports conversation detail errors", async () => {
    const { result } = renderHook(() => useWikiChat());
    mocks.getStoredAccessToken.mockReturnValue(null);
    await act(async () => {
      await result.current.loadConversation("conv-1");
    });
    expect(result.current.error).toBe("Sessione non disponibile.");

    mocks.getStoredAccessToken.mockReturnValue("token");
    mocks.getWikiConversationDetail.mockRejectedValue("boom");
    await act(async () => {
      await result.current.loadConversation("conv-1");
    });
    expect(result.current.error).toBe("Errore sconosciuto");
    expect(result.current.loading).toBe(false);
  });

  test("ignores blank questions and questions sent while loading", async () => {
    const stream = controlledStream();
    const fetchMock = stubFetch({ "/api/wiki/chat/stream": () => stream.response });
    const { result } = renderHook(() => useWikiChat());

    await act(async () => {
      await result.current.sendMessage("   ");
    });
    expect(fetchMock).not.toHaveBeenCalled();

    let pending: Promise<void> = Promise.resolve();
    act(() => {
      pending = result.current.sendMessage("Prima");
    });
    await waitFor(() => expect(result.current.loading).toBe(true));
    await act(async () => {
      await result.current.sendMessage("Seconda");
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    stream.push(event("done", { answer: "Fatto", conversation_id: "c-1" }));
    stream.close();
    await act(async () => {
      await pending;
    });
    expect(result.current.loading).toBe(false);
  });

  test("sends without auth header and tracks stream phases", async () => {
    mocks.getStoredAccessToken.mockReturnValue(null);
    const stream = controlledStream();
    const fetchMock = stubFetch({ "/api/wiki/chat/stream": () => stream.response });
    const { result } = renderHook(() => useWikiChat("art.md"));

    let pending: Promise<void> = Promise.resolve();
    act(() => {
      pending = result.current.sendMessage("  Domanda  ");
    });
    await waitFor(() => expect(result.current.responsePhase).toBe("routing"));
    const [, init] = fetchMock.mock.calls[0];
    expect(init.headers).toEqual({ "Content-Type": "application/json" });
    expect(JSON.parse(String(init.body))).toEqual({
      question: "Domanda",
      context_article: "art.md",
      conversation_id: null,
      module_key: "catasto",
      page_path: "/catasto/particelle",
    });

    stream.push(": ping\n\n");
    stream.push(event("meta", { mode: "docs_only", found: true }));
    await waitFor(() => expect(result.current.responsePhase).toBe("retrieving_docs"));
    expect(assistant(result)).toMatchObject({ mode: "docs_only", found: true, conversationId: null });
    expect(result.current.timeToFirstChunkMs).not.toBeNull();

    stream.push(event("meta", { mode: "live_data" }));
    await waitFor(() => expect(result.current.responsePhase).toBe("retrieving_live_data"));
    stream.push(event("delta", {}));
    await waitFor(() => expect(result.current.responsePhase).toBe("streaming"));
    expect(assistant(result)?.content).toBe("");

    stream.push(event("meta", { mode: "logic" }));
    await waitFor(() => expect(result.current.responsePhase).toBe("retrieving_live_data"));
    stream.push(event("meta", { mode: "docs_only" }));
    await waitFor(() => expect(result.current.responsePhase).toBe("retrieving_docs"));
    stream.push(event("meta", { mode: "hybrid" }));
    await waitFor(() => expect(result.current.responsePhase).toBe("retrieving_live_data"));
    stream.push(event("meta", {}));
    stream.push(event("delta", { text: "Ciao" }));
    await waitFor(() => expect(assistant(result)?.content).toBe("Ciao"));
    expect(assistant(result)?.mode).toBeUndefined();
    stream.push(event("delta", {}));
    stream.push(event("done", {}));
    stream.close();
    await act(async () => {
      await pending;
    });

    expect(result.current.responsePhase).toBe("idle");
    expect(assistant(result)).toMatchObject({ content: "Ciao", conversationId: null });
    expect(result.current.conversationId).toBeNull();
    // The post-send conversation reload has no token either.
    expect(result.current.error).toBe("Sessione non disponibile.");
    expect(result.current.loading).toBe(false);
  });

  test("keeps the known conversation id when chunks omit it", async () => {
    stubFetch({
      "/api/wiki/chat/stream": [
        () => sseResponse([event("done", { answer: "Uno", conversation_id: "c-1" })]),
        () => sseResponse([event("meta", { mode: "hybrid" }), event("done", {}) + "\n\n"]),
      ],
    });
    const { result } = renderHook(() => useWikiChat());

    await act(async () => {
      await result.current.sendMessage("Prima");
    });
    expect(result.current.conversationId).toBe("c-1");

    await act(async () => {
      await result.current.sendMessage("Seconda");
    });
    const assistants = result.current.messages.filter((message) => message.role === "assistant");
    expect(assistants[1]).toMatchObject({ content: "", mode: "hybrid", conversationId: "c-1" });
    expect(result.current.conversationId).toBe("c-1");
  });

  test("handles trailing done chunks without separator", async () => {
    stubFetch({
      "/api/wiki/chat/stream": () =>
        sseResponse(['event: done\ndata: {"event":"done","data":{"answer":"Coda","conversation_id":"c-7"}}']),
    });
    const { result } = renderHook(() => useWikiChat());
    await act(async () => {
      await result.current.sendMessage("Domanda");
    });
    expect(assistant(result)).toMatchObject({ content: "Coda", conversationId: "c-7" });
    expect(result.current.conversationId).toBe("c-7");
  });

  test("raises trailing error chunks with explicit status and detail", async () => {
    stubFetch({
      "/api/wiki/chat/stream": () =>
        sseResponse(['data: {"event":"error","data":{"status_code":422,"detail":"Domanda non valida"}}']),
    });
    const { result } = renderHook(() => useWikiChat());
    await act(async () => {
      await result.current.sendMessage("Domanda");
    });
    expect(result.current.error).toBe("Domanda non valida");
    expect(assistant(result)).toMatchObject({ content: "Si è verificato un errore: Domanda non valida", found: false });
    expect(result.current.responsePhase).toBe("idle");
  });

  test("stops at a separated error chunk and ignores the events after it", async () => {
    const fetchMock = stubFetch({
      "/api/wiki/chat/stream": () =>
        sseResponse([
          event("delta", { text: "Parziale" }) +
            event("error", { status_code: 422, detail: "Domanda non valida" }) +
            event("delta", { text: "Ignorato" }),
        ]),
    });
    const { result } = renderHook(() => useWikiChat());
    await act(async () => {
      await result.current.sendMessage("Domanda");
    });
    expect(result.current.error).toBe("Domanda non valida");
    expect(assistant(result)).toMatchObject({ content: "Si è verificato un errore: Domanda non valida", found: false });
    expect(fetchMock.mock.calls.map(([url]) => String(url))).not.toContain("/api/wiki/chat");
  });

  test("delivers separated chunks before the trailing chunk", async () => {
    stubFetch({
      "/api/wiki/chat/stream": () =>
        sseResponse([
          event("meta", { mode: "docs_only", conversation_id: "c-8" }) +
            event("delta", { text: "Testo" }) +
            'data: {"event":"done","data":{"answer":"Finale"}}',
        ]),
    });
    const { result } = renderHook(() => useWikiChat());
    await act(async () => {
      await result.current.sendMessage("Domanda");
    });
    expect(assistant(result)).toMatchObject({ content: "Finale", mode: "docs_only", conversationId: "c-8" });
    expect(result.current.conversationId).toBe("c-8");
    expect(result.current.responsePhase).toBe("idle");
  });

  test("falls back after a trailing error chunk without status and detail", async () => {
    stubFetch({
      "/api/wiki/chat/stream": () => sseResponse(['data: {"event":"error","data":{}}']),
      "/api/wiki/chat": () => ({
        ok: true,
        json: async () => ({ answer: "Sync", sources: [], found: true, mode: "docs_only" }),
      }),
    });
    const { result } = renderHook(() => useWikiChat());
    await act(async () => {
      await result.current.sendMessage("Domanda");
    });
    expect(assistant(result)).toMatchObject({ content: "Sync", found: true, conversationId: null });
    expect(result.current.conversationId).toBeNull();
    expect(result.current.responsePhase).toBe("idle");
  });

  test("falls back after an error event that follows a meta chunk", async () => {
    stubFetch({
      "/api/wiki/chat/stream": [
        () => sseResponse([event("done", { answer: "Uno", conversation_id: "c-1" })]),
        () => sseResponse([event("meta", { mode: "hybrid" }), event("error", {})]),
      ],
      "/api/wiki/chat": () => ({
        ok: true,
        json: async () => ({ answer: "Sync", sources: [], found: false }),
      }),
    });
    const { result } = renderHook(() => useWikiChat());
    await act(async () => {
      await result.current.sendMessage("Prima");
    });
    await act(async () => {
      await result.current.sendMessage("Seconda");
    });
    const assistants = result.current.messages.filter((message) => message.role === "assistant");
    expect(assistants[1]).toMatchObject({ content: "Sync", found: false, conversationId: "c-1" });
    expect(result.current.conversationId).toBe("c-1");
  });

  test("reports synchronous fallback HTTP errors", async () => {
    stubFetch({
      "/api/wiki/chat/stream": () => sseResponse([]),
      "/api/wiki/chat": () => ({
        ok: false,
        status: 502,
        json: async () => {
          throw new Error("invalid json");
        },
      }),
    });
    const { result } = renderHook(() => useWikiChat());
    await act(async () => {
      await result.current.sendMessage("Domanda");
    });
    expect(result.current.error).toBe("Errore 502");
    expect(assistant(result)).toMatchObject({ content: "Si è verificato un errore: Errore 502", found: false });
    expect(mocks.clearStoredAccessToken).not.toHaveBeenCalled();
  });

  test("clears the token on forbidden stream responses", async () => {
    stubFetch({
      "/api/wiki/chat/stream": () => ({
        ok: false,
        status: 403,
        body: null,
        json: async () => {
          throw new Error("invalid json");
        },
      }),
    });
    const { result } = renderHook(() => useWikiChat());
    await act(async () => {
      await result.current.sendMessage("Domanda");
    });
    expect(result.current.error).toBe("Errore 403");
    expect(mocks.clearStoredAccessToken).toHaveBeenCalledTimes(1);
  });

  test("uses fallback messages for non-string error payloads", async () => {
    stubFetch({
      "/api/wiki/chat/stream": [
        () => ({ ok: false, status: 400, body: null, json: async () => "oops" }),
        () => ({ ok: false, status: 400, body: null, json: async () => ({ detail: { code: 1 } }) }),
      ],
    });
    const { result } = renderHook(() => useWikiChat());
    await act(async () => {
      await result.current.sendMessage("Prima");
    });
    expect(result.current.error).toBe("Errore 400");
    await act(async () => {
      await result.current.sendMessage("Seconda");
    });
    expect(result.current.error).toBe("Errore 400");
  });

  test("surfaces network errors without synchronous retry", async () => {
    const fetchMock = stubFetch({
      "/api/wiki/chat/stream": [
        () => Promise.reject(new TypeError("Failed to fetch")),
        () => Promise.reject("offline"),
        () => Promise.reject(new DOMException("Rete assente", "NetworkError")),
      ],
    });
    const { result } = renderHook(() => useWikiChat());
    await act(async () => {
      await result.current.sendMessage("Prima");
    });
    expect(result.current.error).toBe("Failed to fetch");
    await act(async () => {
      await result.current.sendMessage("Seconda");
    });
    expect(result.current.error).toBe("Errore sconosciuto");
    await act(async () => {
      await result.current.sendMessage("Terza");
    });
    // jsdom DOMException is not an Error instance here, so the generic fallback message is used.
    expect(result.current.error).toBe("Errore sconosciuto");
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  test("silently ignores abort errors raised without cancellation", async () => {
    stubFetch({ "/api/wiki/chat/stream": () => Promise.reject(new DOMException("Interrotto", "AbortError")) });
    const { result } = renderHook(() => useWikiChat());
    await act(async () => {
      await result.current.sendMessage("Domanda");
    });
    expect(result.current.error).toBeNull();
    expect(assistant(result)?.content).toBe("");
    expect(result.current.responsePhase).toBe("routing");
    expect(result.current.loading).toBe(false);
  });

  test("ignores chunks received after the stream is cancelled", async () => {
    const stream = controlledStream();
    stubFetch({ "/api/wiki/chat/stream": () => stream.response });
    const { result } = renderHook(() => useWikiChat());

    let pending: Promise<void> = Promise.resolve();
    act(() => {
      pending = result.current.sendMessage("Domanda");
    });
    stream.push(event("meta", { mode: "hybrid", conversation_id: "c-3" }));
    await waitFor(() => expect(result.current.conversationId).toBe("c-3"));

    act(() => {
      result.current.clearMessages();
    });
    expect(result.current.messages).toEqual([]);
    expect(result.current.conversationId).toBeNull();
    expect(result.current.timeToFirstChunkMs).toBeNull();

    stream.push(event("done", { answer: "Tardi", conversation_id: "c-4" }));
    stream.close();
    await act(async () => {
      await pending;
    });
    expect(result.current.messages).toEqual([]);
    expect(result.current.conversationId).toBeNull();
    expect(result.current.loading).toBe(false);
  });

  test("stops quietly when the stream request is aborted", async () => {
    stubFetch({
      "/api/wiki/chat/stream": (_url, init) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => reject(new DOMException("Interrotto", "AbortError")));
        }),
    });
    const { result } = renderHook(() => useWikiChat());

    let pending: Promise<void> = Promise.resolve();
    act(() => {
      pending = result.current.sendMessage("Domanda");
    });
    await waitFor(() => expect(result.current.loading).toBe(true));
    act(() => {
      result.current.clearMessages();
    });
    await act(async () => {
      await pending;
    });
    expect(result.current.error).toBeNull();
    expect(result.current.messages).toEqual([]);
    expect(result.current.loading).toBe(false);
  });

  test("ignores synchronous fallback responses after cancellation", async () => {
    const syncResponse = deferred<unknown>();
    stubFetch({
      "/api/wiki/chat/stream": () => sseResponse([]),
      "/api/wiki/chat": () => syncResponse.promise,
    });
    const { result } = renderHook(() => useWikiChat());

    let pending: Promise<void> = Promise.resolve();
    act(() => {
      pending = result.current.sendMessage("Domanda");
    });
    await waitFor(() => expect(result.current.responsePhase).toBe("retrieving_docs"));
    act(() => {
      result.current.clearMessages();
    });
    syncResponse.resolve({
      ok: true,
      json: async () => ({ answer: "Tardi", sources: [], found: true, conversation_id: "c-5" }),
    });
    await act(async () => {
      await pending;
    });
    expect(result.current.messages).toEqual([]);
    expect(result.current.conversationId).toBeNull();
    expect(result.current.responsePhase).toBe("idle");
    expect(result.current.loading).toBe(false);
  });
});
