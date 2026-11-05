"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";

import { createWikiRequestWithArtifacts, getMyWikiRequests, getWikiArticles } from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import { buildWikiRequestPayload, captureWikiRequestArtifacts, prepareWikiSupportHref } from "./request-support";
import { ChatMessageItem, ChatScopeHeader } from "./chat-panel-sections";
import {
  formatArticleLabel,
  WikiArticleContentPanel,
  WikiArticleIndexPanel,
  WikiSupportConversationsPanel,
} from "./wiki-page-panels";
import type { WikiArticleGroup, WikiChatMessage, WikiChatResponsePhase, WikiRequest } from "./types";
import { useWikiChat } from "./useWikiChat";

async function fetchArticles(): Promise<WikiArticleGroup[]> {
  const token = getStoredAccessToken();
  if (!token) return [];
  return getWikiArticles(token);
}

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
  const [articles, setArticles] = useState<WikiArticleGroup[]>([]);
  const [selected, setSelected] = useState<WikiArticleGroup | null>(null);
  const [loadingArticles, setLoadingArticles] = useState(true);
  const [articleQuery, setArticleQuery] = useState("");
  const [myRequests, setMyRequests] = useState<WikiRequest[]>([]);
  const [requestSuccessMessage, setRequestSuccessMessage] = useState<string | null>(null);
  const initialConversationId = searchParams.get("conversation");
  const initialQuestion = searchParams.get("q")?.trim() ?? "";
  const autoAskedQuestionRef = useRef<string | null>(null);

  const [chatScope, setChatScope] = useState<"article" | "codebase">("codebase");
  const chatContextArticle = chatScope === "article" ? selected?.source_file : undefined;
  const {
    messages,
    conversationId,
    conversations,
    loading,
    responsePhase,
    timeToFirstChunkMs,
    error,
    sendMessage,
    loadConversation,
  } = useWikiChat(chatContextArticle, initialConversationId);
  const normalizedQuery = articleQuery.trim().toLowerCase();
  const filteredArticles = normalizedQuery
    ? articles.filter((article) => {
        const label = formatArticleLabel(article.source_file).toLowerCase();
        return (
          label.includes(normalizedQuery) ||
          article.source_file.toLowerCase().includes(normalizedQuery)
        );
      })
    : articles;

  useEffect(() => {
    fetchArticles()
      .then((data) => {
        setArticles(data);
        if (data.length > 0) {
          setSelected(data[0]);
        }
      })
      .finally(() => setLoadingArticles(false));
  }, []);

  useEffect(() => {
    async function loadMyRequests() {
      const token = getStoredAccessToken();
      if (!token) return;
      try {
        const items = await getMyWikiRequests(token);
        setMyRequests(items.slice(0, 5));
      } catch {
        setMyRequests([]);
      }
    }

    void loadMyRequests();
  }, []);

  useEffect(() => {
    if (filteredArticles.length === 0) {
      return;
    }

    if (!selected || !filteredArticles.some((article) => article.source_file === selected.source_file)) {
      setSelected(filteredArticles[0]);
    }
  }, [filteredArticles, selected]);

  useEffect(() => {
    if (!initialQuestion) {
      return;
    }
    setChatScope("codebase");
    if (autoAskedQuestionRef.current === initialQuestion) {
      return;
    }
    autoAskedQuestionRef.current = initialQuestion;
    void sendMessage(initialQuestion);
  }, [initialQuestion, sendMessage]);

  function supportRequestParams(intent: "help_request" | "bug_report" | "feature_request", answer: string) {
    return { intent, pathname, contextArticle: chatContextArticle, conversationId, messages, assistantAnswer: answer };
  }

  async function handleQuickRequest(intent: "help_request" | "bug_report" | "feature_request", answer: string) {
    const token = getStoredAccessToken();
    if (!token) {
      return;
    }
    const payload = buildWikiRequestPayload({ ...supportRequestParams(intent, answer), sourceChannel: "wiki_page" });
    const artifacts = await captureWikiRequestArtifacts();
    const created = await createWikiRequestWithArtifacts(token, payload, artifacts);
    setMyRequests((current) => [created, ...current.filter((item) => item.id !== created.id)].slice(0, 5));
    setRequestSuccessMessage("Segnalazione registrata nel supporto Wiki.");
  }

  async function handleOpenSupport(intent: "help_request" | "bug_report" | "feature_request", answer: string) {
    const href = await prepareWikiSupportHref(supportRequestParams(intent, answer));
    window.location.href = href;
  }

  return (
    <div className="space-y-4">
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_420px]">
        <article className="panel-card border-[#e7eee8] bg-gradient-to-r from-white via-[#fbfcf8] to-[#f3f7f0] px-5 py-4">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-3">
                <p className="label-caption text-[#1D4E35]">Knowledge Base</p>
                <span className="rounded-full bg-[#eaf4ec] px-2.5 py-1 text-[11px] font-semibold text-[#1D4E35]">
                  {articles.length} documenti
                </span>
                <span className="rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-gray-600 ring-1 ring-[#dbe7dc]">
                  {messages.length} messaggi
                </span>
              </div>
              <h3 className="mt-2 font-newsreader text-2xl text-[#173224]">Wiki operativa GAIA</h3>
              <p className="mt-1 max-w-3xl text-sm text-gray-600">
                Indice, assistente e documento nello stesso workspace. L&apos;assistente resta subito visibile senza scorrere la pagina.
              </p>
            </div>
          </div>
        </article>

        <article className="panel-card min-w-0 xl:sticky xl:top-4">
          <ChatPanel
            contextArticle={selected?.source_file}
            scope={chatScope}
            onScopeChange={setChatScope}
            messages={messages}
            loading={loading}
            responsePhase={responsePhase}
            timeToFirstChunkMs={timeToFirstChunkMs}
            error={error}
            onSend={sendMessage}
            onQuickRequest={handleQuickRequest}
            onOpenSupport={handleOpenSupport}
          />
          {requestSuccessMessage ? (
            <p className="mt-3 text-sm font-medium text-emerald-700">{requestSuccessMessage}</p>
          ) : null}
        </article>
      </div>

      <WikiSupportConversationsPanel
        conversationId={conversationId}
        conversations={conversations}
        loadConversation={loadConversation}
      />

      <article className="panel-card">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="label-caption text-[#1D4E35]">Le tue richieste</p>
            <p className="mt-1 text-sm text-gray-500">Ultime segnalazioni registrate dal tuo account nel supporto Wiki.</p>
          </div>
          <a href="/wiki/support" className="text-sm font-medium text-[#1D4E35] underline underline-offset-2">Vai al supporto</a>
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {myRequests.length > 0 ? myRequests.map((item) => (
            <div key={item.id} className="rounded-2xl border border-gray-200 bg-[#fafaf7] px-4 py-3">
              <div className="flex flex-wrap gap-2">
                <span className="rounded-full border border-gray-200 bg-white px-2 py-0.5 text-xs font-medium text-gray-700">{item.request_type}</span>
                <span className="rounded-full border border-gray-200 bg-white px-2 py-0.5 text-xs font-medium text-gray-700">{item.status}</span>
                {item.module_key ? <span className="rounded-full border border-gray-200 bg-white px-2 py-0.5 text-xs text-gray-600">{item.module_key}</span> : null}
              </div>
              <p className="mt-2 text-sm font-medium text-gray-900">{item.user_question}</p>
            </div>
          )) : <p className="text-sm text-gray-400">Nessuna richiesta registrata dal tuo account.</p>}
        </div>
      </article>

      <div className="grid items-start gap-4 xl:grid-cols-[420px_minmax(0,1fr)]">
        <WikiArticleIndexPanel
          articles={articles}
          filteredArticles={filteredArticles}
          articleQuery={articleQuery}
          setArticleQuery={setArticleQuery}
          loadingArticles={loadingArticles}
          selected={selected}
          setSelected={setSelected}
        />

        <div className="grid gap-4">
          <WikiArticleContentPanel selected={selected} />
        </div>
      </div>
    </div>
  );
}
