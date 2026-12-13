import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { useWikiChat } from "@/features/wiki/useWikiChat";

const mocks = vi.hoisted(() => ({
  calls: [] as string[],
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

function emptyStream() {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.close();
    },
  });
  return { ok: true, status: 200, body, json: async () => ({}) };
}

function doneStream() {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode('event: done\ndata: {"event":"done","data":{"answer":"Ok"}}\n\n'));
      controller.close();
    },
  });
  return { ok: true, status: 200, body, json: async () => ({}) };
}

type Handler = () => unknown;

function stubFetch(handlers: Record<string, Handler>) {
  const fetchMock = vi.fn(async (...args: [RequestInfo | URL, RequestInit]) => {
    const url = String(args[0]);
    mocks.calls.push(`fetch:${url}`);
    return handlers[url]();
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

async function send(result: { current: ReturnType<typeof useWikiChat> }, question: string) {
  await act(async () => {
    await result.current.sendMessage(question);
  });
}

function expectedBody(conversationId: string | null) {
  return JSON.stringify({
    question: "Domanda",
    context_article: "art-1",
    conversation_id: conversationId,
    module_key: "catasto",
    page_path: "/catasto/particelle",
  });
}

describe("useWikiChat request shape (W1260)", () => {
  beforeEach(() => {
    window.history.replaceState({}, "", "/catasto/particelle");
    mocks.calls.length = 0;
    mocks.clearStoredAccessToken.mockReset();
    mocks.getStoredAccessToken.mockReset().mockImplementation(() => {
      mocks.calls.push("token");
      return "tok";
    });
    mocks.getApiBaseUrl.mockReset().mockImplementation(() => {
      mocks.calls.push("base");
      return "/api";
    });
    mocks.getWikiConversationDetail.mockReset();
    mocks.getWikiConversations.mockReset().mockResolvedValue([]);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  test.each([
    { token: "tok" as string | null, headers: { "Content-Type": "application/json", Authorization: "Bearer tok" } },
    { token: null as string | null, headers: { "Content-Type": "application/json" } },
  ])("sends identical init to stream and synchronous endpoints (token $token)", async ({ token, headers }) => {
    mocks.getStoredAccessToken.mockImplementation(() => {
      mocks.calls.push("token");
      return token;
    });
    const fetchMock = stubFetch({
      "/api/wiki/chat/stream": emptyStream,
      "/api/wiki/chat": () => ({
        ok: true,
        status: 200,
        json: async () => ({ answer: "Sync", conversation_id: "c-9", sources: [], found: true, mode: "docs_only" }),
      }),
    });
    const { result } = renderHook(() => useWikiChat("art-1", null));
    await waitFor(() => expect(mocks.calls).toContain("token"));
    mocks.calls.length = 0;

    await send(result, "  Domanda  ");

    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual(["/api/wiki/chat/stream", "/api/wiki/chat"]);
    const [streamInit, syncInit] = fetchMock.mock.calls.map(([, init]) => init);
    for (const init of [streamInit, syncInit]) {
      expect(Object.keys(init)).toEqual(["method", "signal", "headers", "body"]);
      expect(init.method).toBe("POST");
      expect(init.signal).toBeInstanceOf(AbortSignal);
      expect(init.headers).toEqual(headers);
      expect(Object.keys(init.headers as object)).toEqual(Object.keys(headers));
      expect(init.body).toBe(expectedBody(null));
    }
    expect(streamInit.signal).toBe(syncInit.signal);
    expect(mocks.calls.slice(0, 6)).toEqual([
      "base",
      "token",
      "fetch:/api/wiki/chat/stream",
      "base",
      "token",
      "fetch:/api/wiki/chat",
    ]);
    expect(result.current.conversationId).toBe("c-9");
    expect(result.current.messages[1]).toMatchObject({ content: "Sync", conversationId: "c-9" });
  });

  test("propagates the current conversation id in the stream body", async () => {
    mocks.getWikiConversationDetail.mockResolvedValue({ id: "conv-1", messages: [] });
    const fetchMock = stubFetch({ "/api/wiki/chat/stream": doneStream });
    const { result } = renderHook(() => useWikiChat("art-1", "conv-1"));
    await waitFor(() => expect(result.current.conversationId).toBe("conv-1"));
    await waitFor(() => expect(result.current.loading).toBe(false));

    await send(result, "Domanda");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1].body).toBe(expectedBody("conv-1"));
    expect(result.current.messages[1]).toMatchObject({ content: "Ok" });
  });

  test("surfaces a base URL failure before any fetch or token read", async () => {
    const fetchMock = stubFetch({});
    const { result } = renderHook(() => useWikiChat());
    await waitFor(() => expect(mocks.getWikiConversations).toHaveBeenCalled());
    mocks.calls.length = 0;
    mocks.getApiBaseUrl.mockImplementation(() => {
      mocks.calls.push("base");
      throw new Error("base rotta");
    });

    await send(result, "Domanda");

    expect(fetchMock).not.toHaveBeenCalled();
    expect(mocks.calls).toEqual(["base"]);
    expect(result.current.error).toBe("base rotta");
    expect(result.current.messages[1]).toMatchObject({ content: "Si è verificato un errore: base rotta", found: false });
  });

  test("surfaces a token read failure after the base URL and before fetch", async () => {
    const fetchMock = stubFetch({});
    const { result } = renderHook(() => useWikiChat());
    await waitFor(() => expect(mocks.getWikiConversations).toHaveBeenCalled());
    mocks.calls.length = 0;
    mocks.getStoredAccessToken.mockImplementation(() => {
      mocks.calls.push("token");
      throw new Error("token rotto");
    });

    await send(result, "Domanda");

    expect(fetchMock).not.toHaveBeenCalled();
    expect(mocks.calls[0]).toBe("base");
    expect(mocks.calls[1]).toBe("token");
    expect(result.current.error).toBe("token rotto");
  });

  test.each([
    { status: 500, payload: { detail: "Dettaglio sync" }, message: "Dettaglio sync", cleared: false },
    { status: 401, payload: { detail: "Non autorizzato" }, message: "Non autorizzato", cleared: true },
    { status: 403, payload: { detail: 3 }, message: "Errore 403", cleared: true },
  ])("maps synchronous fallback error $status", async ({ status, payload, message, cleared }) => {
    stubFetch({
      "/api/wiki/chat/stream": () => ({ ok: false, status: 503, json: async () => ({ detail: "Stream giu" }) }),
      "/api/wiki/chat": () => ({ ok: false, status, json: async () => payload }),
    });
    const { result } = renderHook(() => useWikiChat());

    await send(result, "Domanda");

    expect(result.current.error).toBe(message);
    expect(result.current.messages[1]).toMatchObject({ content: `Si è verificato un errore: ${message}`, found: false });
    expect(mocks.clearStoredAccessToken).toHaveBeenCalledTimes(cleared ? 1 : 0);
    expect(result.current.responsePhase).toBe("idle");
  });

  test("does not retry synchronously on a 4xx stream error with string detail", async () => {
    const fetchMock = stubFetch({
      "/api/wiki/chat/stream": () => ({ ok: false, status: 422, json: async () => ({ detail: "Domanda non valida" }) }),
    });
    const { result } = renderHook(() => useWikiChat());

    await send(result, "Domanda");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.current.error).toBe("Domanda non valida");
  });
});
