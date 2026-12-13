import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { useWikiChat } from "@/features/wiki/useWikiChat";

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

function event(name: string, data: Record<string, unknown>): string {
  return `event: ${name}\ndata: ${JSON.stringify({ event: name, data })}\n\n`;
}

const UNKNOWN_EVENT = 'event: tool\ndata: {"name":"lookup"}\n\n';

type Step =
  | { push: string }
  | { close: true }
  | { clear: true };

type AssistantView = {
  content: string;
  conversationId?: string | null;
  mode?: string;
  found?: boolean;
  sources?: unknown[];
  evidences?: unknown[];
  tool_calls?: unknown[];
};

type Snapshot = {
  phase: string;
  conv: string | null;
  ttfc: number | null;
  loading: boolean;
  error: string | null;
  count: number;
  assistant: AssistantView | null;
};

type Scenario = {
  name: string;
  steps: Step[];
  fallback?: Record<string, unknown>;
  expected: Snapshot[];
  clearedToken?: boolean;
  measures: number;
};

const START: Snapshot = {
  phase: "routing",
  conv: null,
  ttfc: null,
  loading: true,
  error: null,
  count: 2,
  assistant: { content: "", conversationId: null },
};

function snap(previous: Snapshot, patch: Partial<Snapshot>, assistant?: Partial<AssistantView>): Snapshot {
  return {
    ...previous,
    ...patch,
    assistant: assistant && previous.assistant ? { ...previous.assistant, ...assistant } : (patch.assistant ?? previous.assistant),
  };
}

const PROVIDER_META = {
  mode: "hybrid",
  found: true,
  conversation_id: "c1",
  sources: [],
  evidences: [],
  tool_calls: [],
  stream_mode: "provider",
};

const A1 = snap(START, { phase: "streaming", conv: "c1", ttfc: 60 }, {
  mode: "hybrid",
  found: true,
  sources: [],
  evidences: [],
  tool_calls: [],
  conversationId: "c1",
});
const A2 = snap(A1, {}, { content: "GAIA è" });
const A3 = snap(A2, {}, { content: "GAIA è la piattaforma" });
const A4 = snap(A3, { phase: "idle", conv: "c2" }, { content: "Risposta finale", conversationId: "c2" });

const B1 = snap(START, { phase: "retrieving_docs", ttfc: 60 }, { mode: "docs_only", found: false, conversationId: null });
const B2 = snap(B1, { phase: "streaming" }, { content: "" });
const B3 = snap(B2, {}, { content: "Ciao" });
const B5 = snap(B3, { phase: "idle" }, { conversationId: null });

const C1 = snap(START, { phase: "retrieving_live_data", conv: "c1", ttfc: 60 }, { mode: "live_data", conversationId: "c1" });
const C2 = snap(C1, { phase: "retrieving_docs" }, { mode: "docs_only", conversationId: null });
const C3 = snap(C2, { phase: "retrieving_live_data" }, { mode: "logic" });
const C4 = snap(C3, { phase: "retrieving_docs" }, { mode: "docs_only" });
const C5 = snap(C4, { phase: "retrieving_live_data" }, { mode: "hybrid" });
const C6 = snap(C5, { phase: "retrieving_docs" }, { mode: "docs_only" });
const C7 = snap(C6, {}, { mode: undefined });
const C8 = snap(C7, {}, { mode: "ignoto" });

const D1 = snap(START, { phase: "streaming", ttfc: 60 }, { content: "x" });
const D2 = snap(D1, {}, { content: "x y" });
const D3 = snap(D2, { phase: "idle" }, { conversationId: null });

const E1 = snap(START, { phase: "idle", conv: "cD" }, { content: "early", conversationId: "cD" });
const E2 = snap(E1, { phase: "streaming", ttfc: 60 }, { mode: "docs_only", conversationId: null });
const E3 = snap(E2, { phase: "idle" }, { conversationId: null });

const F1 = snap(START, { phase: "retrieving_docs", ttfc: 60 }, { mode: "docs_only" });
const F2 = snap(F1, { phase: "idle", loading: false, error: "Bad" }, {
  content: "Si è verificato un errore: Bad",
  found: false,
});

const G1 = snap(START, { phase: "idle", loading: false, error: "Errore stream Wiki" }, {
  content: "Si è verificato un errore: Errore stream Wiki",
  found: false,
});

const FALLBACK_RESPONSE = {
  answer: "Fallback",
  sources: [],
  evidences: [],
  tool_calls: [],
  mode: "docs_only",
  found: true,
  conversation_id: "cF",
};
const FALLBACK_ASSISTANT: AssistantView = {
  content: "Fallback",
  sources: [],
  evidences: [],
  tool_calls: [],
  mode: "docs_only",
  found: true,
  conversationId: "cF",
};
const H1 = snap(START, { phase: "idle", conv: "cF", ttfc: 60, loading: false, assistant: FALLBACK_ASSISTANT });
const I1 = snap(START, { phase: "streaming", ttfc: 60 }, { content: "uno" });
const I3 = snap(I1, { phase: "idle", conv: "cF", loading: false }, FALLBACK_ASSISTANT);

const J1 = snap(START, { phase: "streaming", conv: "c1", ttfc: 60 }, {
  mode: "hybrid",
  found: true,
  sources: [],
  evidences: [],
  tool_calls: [],
  conversationId: "c1",
});
const J2: Snapshot = { phase: "idle", conv: null, ttfc: null, loading: true, error: null, count: 0, assistant: null };

const SCENARIOS: Scenario[] = [
  {
    name: "provider meta, deltas and done with a new conversation id",
    steps: [
      { push: event("meta", PROVIDER_META) },
      { push: event("delta", { text: "GAIA è" }) },
      { push: event("delta", { text: "la piattaforma" }) },
      { push: event("done", { answer: "Risposta finale", conversation_id: "c2" }) },
      { close: true },
    ],
    measures: 1,
    expected: [START, A1, A2, A3, A4, snap(A4, { loading: false })],
  },
  {
    name: "docs_only meta without conversation, empty deltas and empty done",
    steps: [
      { push: event("meta", { mode: "docs_only", found: false, stream_mode: "synthetic" }) },
      { push: event("delta", {}) },
      { push: event("delta", { text: "Ciao" }) },
      { push: event("delta", {}) },
      { push: event("done", {}) },
      { close: true },
    ],
    measures: 1,
    expected: [START, B1, B2, B3, B3, B5, snap(B5, { loading: false })],
  },
  {
    name: "every meta mode, missing mode and unknown mode measure the first chunk once",
    steps: [
      { push: event("meta", { mode: "live_data", conversation_id: "c1" }) },
      { push: event("meta", { mode: "docs_only" }) },
      { push: event("meta", { mode: "logic" }) },
      { push: event("meta", { mode: "docs_only" }) },
      { push: event("meta", { mode: "hybrid", stream_mode: "synthetic" }) },
      { push: event("meta", { mode: "docs_only" }) },
      { push: event("meta", {}) },
      { push: event("meta", { mode: "ignoto" }) },
      { close: true },
    ],
    measures: 1,
    expected: [START, C1, C2, C3, C4, C5, C6, C7, C8, snap(C8, { loading: false })],
  },
  {
    name: "delta before meta measures the first chunk and ignores its conversation id",
    steps: [
      { push: event("delta", { text: "x", conversation_id: "cX" }) },
      { push: event("delta", { text: "y" }) },
      { push: UNKNOWN_EVENT },
      { push: event("done", { conversation_id: null }) },
      { close: true },
    ],
    measures: 1,
    expected: [START, D1, D2, D2, D3, snap(D3, { loading: false })],
  },
  {
    name: "done before meta does not measure and meta afterwards does",
    steps: [
      { push: event("done", { answer: "early", conversation_id: "cD" }) },
      { push: event("meta", { mode: "docs_only", stream_mode: "provider" }) },
      { push: event("done", {}) },
      { close: true },
    ],
    measures: 1,
    expected: [START, E1, E2, E3, snap(E3, { loading: false })],
  },
  {
    name: "error event with client status ignores its conversation id and surfaces the detail",
    steps: [
      { push: event("meta", { mode: "docs_only" }) },
      { push: event("error", { status_code: 400, detail: "Bad", conversation_id: "cE" }) },
    ],
    measures: 1,
    expected: [START, F1, F2],
  },
  {
    name: "error event 401 without detail clears the token",
    steps: [{ push: event("error", { status_code: 401 }) }],
    measures: 0,
    expected: [START, G1],
    clearedToken: true,
  },
  {
    name: "error event without status retries the synchronous chat and measures there",
    steps: [{ push: event("error", { detail: "boom", conversation_id: "cE" }) }],
    fallback: FALLBACK_RESPONSE,
    measures: 1,
    expected: [START, H1],
  },
  {
    name: "error after a delta retries without measuring again",
    steps: [
      { push: event("delta", { text: "uno" }) },
      { push: UNKNOWN_EVENT },
      { push: event("error", { status_code: 503 }) },
    ],
    fallback: FALLBACK_RESPONSE,
    measures: 1,
    expected: [START, I1, I1, I3],
  },
  {
    name: "only unknown events fall back to the synchronous chat",
    steps: [{ push: UNKNOWN_EVENT }, { close: true }],
    fallback: FALLBACK_RESPONSE,
    measures: 1,
    expected: [START, START, H1],
  },
  {
    name: "events after an abort are ignored",
    steps: [
      { push: event("meta", PROVIDER_META) },
      { clear: true },
      { push: event("delta", { text: "ignorato" }) },
      { push: event("done", { answer: "ignorato", conversation_id: "cZ" }) },
      { close: true },
    ],
    measures: 1,
    expected: [START, J1, J2, J2, J2, snap(J2, { loading: false })],
  },
  {
    name: "error event after an abort is swallowed",
    steps: [{ clear: true }, { push: event("error", { status_code: 400, detail: "Bad" }) }],
    measures: 0,
    expected: [START, J2, snap(J2, { loading: false })],
  },
];

function view(result: { current: ReturnType<typeof useWikiChat> }): Snapshot {
  const current = result.current;
  const assistant = current.messages[1];
  return {
    phase: current.responsePhase,
    conv: current.conversationId,
    ttfc: current.timeToFirstChunkMs,
    loading: current.loading,
    error: current.error,
    count: current.messages.length,
    assistant: assistant
      ? {
          content: assistant.content,
          conversationId: assistant.conversationId,
          mode: assistant.mode,
          found: assistant.found,
          sources: assistant.sources,
          evidences: assistant.evidences,
          tool_calls: assistant.tool_calls,
        }
      : null,
  };
}

let clock = 100;

async function flush() {
  for (let index = 0; index < 5; index += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

describe("useWikiChat stream event handler state sequence (R929)", () => {
  beforeEach(() => {
    mocks.clearStoredAccessToken.mockReset();
    mocks.getStoredAccessToken.mockReturnValue("token");
    mocks.getApiBaseUrl.mockReturnValue("/api");
    mocks.getWikiConversations.mockResolvedValue([]);
    clock = 100;
    vi.spyOn(performance, "now").mockImplementation(() => clock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  test.each(SCENARIOS)("$name", async ({ steps, fallback, expected, clearedToken, measures }) => {
    const measureSpy = vi.spyOn(performance, "measure").mockImplementation(() => ({}) as PerformanceMeasure);
    let controller: ReadableStreamDefaultController<Uint8Array> | null = null;
    const body = new ReadableStream<Uint8Array>({
      start(streamController) {
        controller = streamController;
      },
    });
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/wiki/chat/stream") {
        return { ok: true, status: 200, body, json: async () => ({}) };
      }
      if (url === "/api/wiki/chat" && fallback) {
        return { ok: true, status: 200, json: async () => fallback };
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useWikiChat());
    await act(flush);

    const seen: Snapshot[] = [];
    await act(async () => {
      void result.current.sendMessage("Domanda");
      await flush();
    });
    seen.push(view(result));
    clock = 160;

    for (const step of steps) {
      await act(async () => {
        if ("push" in step) {
          controller!.enqueue(encoder.encode(step.push));
        } else if ("close" in step) {
          controller!.close();
        } else {
          result.current.clearMessages();
        }
        await flush();
      });
      seen.push(view(result));
    }

    expect(seen).toEqual(expected);
    expect(measureSpy).toHaveBeenCalledTimes(measures);
    expect(mocks.clearStoredAccessToken).toHaveBeenCalledTimes(clearedToken ? 1 : 0);
    expect(fetchMock.mock.calls.map(([input]) => String(input))).toEqual(
      fallback ? ["/api/wiki/chat/stream", "/api/wiki/chat"] : ["/api/wiki/chat/stream"],
    );
  });
});
