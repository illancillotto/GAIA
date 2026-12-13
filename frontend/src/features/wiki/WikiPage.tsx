"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";

import { ChatMessageItem, ChatScopeHeader } from "./chat-panel-sections";
import {
  WikiArticleContentPanel,
  WikiArticleIndexPanel,
  WikiMyRequestsPanel,
  WikiPageHeaderCard,
  WikiSupportConversationsPanel,
} from "./wiki-page-panels";
import type { WikiChatMessage, WikiChatResponsePhase } from "./types";
import { useWikiChat } from "./useWikiChat";
import { useWikiPageEffects, useWikiPageState } from "./useWikiPageState";
import { createWikiPageActions } from "./wiki-page-actions";

const PHASE_LABELS: Record<Exclude<WikiChatResponsePhase, "idle">, string> = {
  routing: "Sto instradando la richiesta",
  retrieving_docs: "Sto cercando nella documentazione",
  retrieving_live_data: "Sto verificando dati e logiche live",
  streaming: "Sto componendo la risposta",
};

function ChatPanel({
  contextArticle,
  scope,
  onScopeChange,
  messages,
  loading,
  responsePhase,
  timeToFirstChunkMs,
  error,
  onSend,
  onQuickRequest,
  onOpenSupport,
}: {
  contextArticle: string | undefined;
  scope: "article" | "codebase";
  onScopeChange: (scope: "article" | "codebase") => void;
  messages: WikiChatMessage[];
  loading: boolean;
  responsePhase: WikiChatResponsePhase;
  timeToFirstChunkMs: number | null;
  error: string | null;
  onSend: (q: string) => void;
  onQuickRequest: (intent: "help_request" | "bug_report" | "feature_request", answer: string) => void;
  onOpenSupport: (intent: "help_request" | "bug_report" | "feature_request", answer: string) => void;
}) {
  const [input, setInput] = useState("");

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!input.trim()) return;
    onSend(input.trim());
    setInput("");
  }

  return (
    <div className="flex h-full min-h-[28rem] flex-col">
      <ChatScopeHeader scope={scope} contextArticle={contextArticle} onScopeChange={onScopeChange} />

      <div className="mt-4 flex-1 space-y-3 overflow-y-auto rounded-xl border border-gray-100 bg-[#fafaf7] p-4">
        {messages.length === 0 ? (
          <p className="pt-8 text-center text-sm text-gray-400">
            Fai una domanda su questo documento o su GAIA in generale.
          </p>
        ) : null}
        {messages.map((msg) => (
          <ChatMessageItem key={msg.id} msg={msg} onQuickRequest={onQuickRequest} onOpenSupport={onOpenSupport} />
        ))}
        {loading ? (
          <div className="flex items-start">
            <div className="rounded-2xl rounded-bl-sm bg-gray-100 px-3 py-2 text-sm text-gray-500">
              <span className="animate-pulse">...</span>
              {responsePhase !== "idle" ? <p className="mt-1 text-xs text-gray-500">{PHASE_LABELS[responsePhase]}</p> : null}
              {timeToFirstChunkMs != null ? <p className="mt-1 text-[11px] text-gray-400">Primo chunk: {timeToFirstChunkMs} ms</p> : null}
            </div>
          </div>
        ) : null}
        {error ? (
          <div className="rounded-xl border border-red-100 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>
        ) : null}
      </div>

      <form onSubmit={handleSubmit} className="mt-4 flex gap-2">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Domanda..."
          disabled={loading}
          className="flex-1 rounded-xl border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#1D4E35] disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={!input.trim() || loading}
          className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#1D4E35] text-white disabled:opacity-40"
        >
          <span className="material-symbols-outlined text-base">send</span>
        </button>
      </form>
    </div>
  );
}

export function WikiPage() {
  const searchParams = useSearchParams();
  const pathname = "/wiki";
  const state = useWikiPageState();
  const initialConversationId = searchParams.get("conversation");
  const initialQuestion = searchParams.get("q")?.trim() ?? "";
  const chatContextArticle = state.chatScope === "article" ? state.selected?.source_file : undefined;
  const chat = useWikiChat(chatContextArticle, initialConversationId);
  const filteredArticles = useWikiPageEffects(state, initialQuestion, chat.sendMessage);
  const actions = createWikiPageActions(state, chat, pathname, chatContextArticle);

  return (
    <div className="space-y-4">
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_420px]">
        <WikiPageHeaderCard articles={state.articles} messages={chat.messages} />

        <article className="panel-card min-w-0 xl:sticky xl:top-4">
          <ChatPanel
            contextArticle={state.selected?.source_file}
            scope={state.chatScope}
            onScopeChange={state.setChatScope}
            messages={chat.messages}
            loading={chat.loading}
            responsePhase={chat.responsePhase}
            timeToFirstChunkMs={chat.timeToFirstChunkMs}
            error={chat.error}
            onSend={chat.sendMessage}
            onQuickRequest={actions.handleQuickRequest}
            onOpenSupport={actions.handleOpenSupport}
          />
          {state.requestSuccessMessage ? (
            <p className="mt-3 text-sm font-medium text-emerald-700">{state.requestSuccessMessage}</p>
          ) : null}
        </article>
      </div>

      <WikiSupportConversationsPanel
        conversationId={chat.conversationId}
        conversations={chat.conversations}
        loadConversation={chat.loadConversation}
      />

      <WikiMyRequestsPanel myRequests={state.myRequests} />

      <div className="grid items-start gap-4 xl:grid-cols-[420px_minmax(0,1fr)]">
        <WikiArticleIndexPanel
          articles={state.articles}
          filteredArticles={filteredArticles}
          articleQuery={state.articleQuery}
          setArticleQuery={state.setArticleQuery}
          loadingArticles={state.loadingArticles}
          selected={state.selected}
          setSelected={state.setSelected}
        />

        <div className="grid gap-4">
          <WikiArticleContentPanel selected={state.selected} />
        </div>
      </div>
    </div>
  );
}
