import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { WikiPage } from "@/features/wiki/WikiPage";
import type { WikiArticleGroup, WikiChatMessage } from "@/features/wiki/types";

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
const articles: WikiArticleGroup[] = [{ source_file: ALPHA, chunks: [] }];

const fullAssistant: WikiChatMessage = {
  id: "assistant-full",
  role: "assistant",
  content: "Risposta completa",
  found: false,
  mode: "live_data",
  tool_calls: [{ tool_name: "lookup", success: true, redacted: false }],
  sources: [{ source_file: ALPHA, section_title: null, excerpt: "x" }],
  evidences: [{ type: "docs", label: "Prova", source_key: "k" }],
  timestamp: new Date(0),
};

const bareAssistant: WikiChatMessage = {
  id: "assistant-bare",
  role: "assistant",
  content: "Risposta nuda",
  sources: [],
  evidences: [],
  timestamp: new Date(0),
};

const userMessage: WikiChatMessage = { id: "user-1", role: "user", content: "Domanda utente", timestamp: new Date(0) };

function useChat(messages: WikiChatMessage[], loading = false) {
  mocks.useWikiChat.mockImplementation(() => ({
    messages,
    conversationId: "conv-1",
    conversations: [],
    loading,
    responsePhase: "idle",
    timeToFirstChunkMs: null,
    error: null,
    sendMessage: mocks.sendMessage,
    loadConversation: vi.fn(),
  }));
}

async function renderLoaded() {
  render(<WikiPage />);
  await waitFor(() => expect(screen.queryByText("Caricamento...")).not.toBeInTheDocument());
  await act(async () => {
    await Promise.resolve();
  });
}

const originalLocation = window.location;

function messageWrapper(content: string): HTMLElement {
  return screen.getByText(content).parentElement as HTMLElement;
}

describe("Wiki ChatPanel characterization (R947)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getStoredAccessToken.mockReturnValue("token");
    mocks.getWikiArticles.mockResolvedValue(articles);
    mocks.getMyWikiRequests.mockResolvedValue([]);
    mocks.captureWikiRequestArtifacts.mockResolvedValue({});
    mocks.prepareWikiSupportHref.mockResolvedValue("/wiki/support?draft_id=abc");
    mocks.createWikiRequestWithArtifacts.mockResolvedValue({ id: "req", request_type: "help_request", status: "new" });
    mocks.useSearchParams.mockReturnValue(new URLSearchParams());
    useChat([userMessage, fullAssistant, bareAssistant]);
  });

  afterEach(() => {
    Object.defineProperty(window, "location", { configurable: true, value: originalLocation });
  });

  test("renders assistant metadata blocks in a fixed order", async () => {
    await renderLoaded();
    const wrapper = messageWrapper("Risposta completa");
    expect(wrapper.className).toBe("flex flex-col gap-1 items-start");
    expect(Array.from(wrapper.children, (child) => child.className)).toEqual([
      "max-w-[90%] rounded-2xl px-3 py-2 text-sm leading-relaxed rounded-bl-sm bg-gray-100 text-gray-900",
      "flex max-w-[90%] flex-wrap gap-1 px-1",
      "flex flex-wrap gap-1 px-1",
      "grid max-w-[90%] gap-1.5 px-1",
      "ml-1 flex max-w-[90%] flex-wrap gap-2 pt-1",
    ]);
    expect(wrapper.children[2].textContent).toBe("ALPHA_guide.md");
    expect(wrapper.children[3].textContent).toContain("Prova");
  });

  test("renders only bubble and badges for an assistant without sources, evidences or fallback", async () => {
    await renderLoaded();
    const wrapper = messageWrapper("Risposta nuda");
    expect(wrapper.children).toHaveLength(2);
    expect(wrapper.children[1].className).toBe("flex max-w-[90%] flex-wrap gap-1 px-1");
  });

  test("renders a user message as a single right-aligned bubble", async () => {
    await renderLoaded();
    const wrapper = messageWrapper("Domanda utente");
    expect(wrapper.className).toBe("flex flex-col gap-1 items-end");
    expect(wrapper.children).toHaveLength(1);
    expect(wrapper.children[0].className).toBe(
      "max-w-[90%] rounded-2xl px-3 py-2 text-sm leading-relaxed rounded-br-sm bg-[#1D4E35] text-white",
    );
  });

  test.each([
    ["Chiedi supporto", "help_request", "border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800 hover:bg-emerald-100"],
    ["Segnala problema", "bug_report", "border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100"],
    ["Richiedi funzionalità", "feature_request", "border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-800 hover:bg-sky-100"],
  ])("quick button %s has no type attribute and records %s", async (label, intent, classes) => {
    await renderLoaded();
    const button = screen.getByRole("button", { name: label });
    expect(button).not.toHaveAttribute("type");
    expect(button.className).toBe(`rounded-full border ${classes}`);
    fireEvent.click(button);
    await waitFor(() => expect(mocks.createWikiRequestWithArtifacts).toHaveBeenCalledTimes(1));
    expect(mocks.createWikiRequestWithArtifacts.mock.calls[0][1]).toEqual(
      expect.objectContaining({ request_type: intent, agent_response: "Risposta completa" }),
    );
  });

  test("full support button is typed and opens a help request draft for the answer", async () => {
    Object.defineProperty(window, "location", { configurable: true, value: { href: "" } });
    await renderLoaded();
    const button = screen.getByRole("button", { name: "Apri supporto completo" });
    expect(button).toHaveAttribute("type", "button");
    expect(button.previousElementSibling?.textContent).toBe("Richiedi funzionalità");
    fireEvent.click(button);
    await waitFor(() => expect(mocks.prepareWikiSupportHref).toHaveBeenCalledTimes(1));
    expect(mocks.prepareWikiSupportHref.mock.calls[0][0]).toEqual(
      expect.objectContaining({ intent: "help_request", assistantAnswer: "Risposta completa" }),
    );
  });

  test("scope toggle highlights the active scope and swaps the context line", async () => {
    await renderLoaded();
    const article = screen.getByRole("button", { name: "Documento selezionato" });
    const codebase = screen.getByRole("button", { name: "Intera codebase" });
    const active = "rounded-lg px-3 py-1.5 text-xs font-medium transition bg-white text-[#1D4E35] shadow-sm";
    const idle = "rounded-lg px-3 py-1.5 text-xs font-medium transition text-gray-500 hover:text-gray-700";
    expect([article.getAttribute("type"), codebase.getAttribute("type")]).toEqual(["button", "button"]);
    expect([article.className, codebase.className]).toEqual([idle, active]);
    expect(article.parentElement?.nextElementSibling?.textContent).toBe("Ricerca su documentazione e codice indicizzati.");

    fireEvent.click(article);
    expect([article.className, codebase.className]).toEqual([active, idle]);
    expect(article.parentElement?.nextElementSibling?.textContent).toBe(`Contesto: ${ALPHA}`);
    expect(article.parentElement?.nextElementSibling?.className).toBe("mt-1 truncate text-xs text-gray-500");
  });

  test("article scope without a selected document shows no context line", async () => {
    mocks.getWikiArticles.mockResolvedValue([]);
    await renderLoaded();
    const article = screen.getByRole("button", { name: "Documento selezionato" });
    fireEvent.click(article);
    expect(article.parentElement?.nextElementSibling).toBeNull();
  });

  test("send button follows the trimmed input and the loading flag", async () => {
    await renderLoaded();
    const input = screen.getByPlaceholderText("Domanda...");
    const send = screen.getByText("send").closest("button") as HTMLButtonElement;
    expect(send).toBeDisabled();
    fireEvent.change(input, { target: { value: "  " } });
    expect(send).toBeDisabled();
    fireEvent.change(input, { target: { value: " ciao " } });
    expect(send).toBeEnabled();
  });

  test("send button stays disabled while loading even with text", async () => {
    useChat([], true);
    await renderLoaded();
    const input = screen.getByPlaceholderText("Domanda...");
    fireEvent.change(input, { target: { value: "ciao" } });
    expect(screen.getByText("send").closest("button")).toBeDisabled();
    expect(input).toBeDisabled();
  });
});
