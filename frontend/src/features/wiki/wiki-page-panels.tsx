"use client";

import type { Dispatch, SetStateAction } from "react";

import { cn } from "@/lib/cn";
import type { WikiArticleGroup, WikiChatMessage, WikiConversationSummary, WikiRequest } from "./types";

export function formatArticleLabel(sourceFile: string): string {
  const filename = sourceFile.slice(sourceFile.lastIndexOf("/") + 1);
  return filename.replace(/\.(md|txt|rst)$/i, "");
}

function ArticleContent({ group }: { group: WikiArticleGroup }) {
  return (
    <div className="space-y-6">
      <div className="space-y-2 border-b border-gray-100 pb-4">
        <p className="label-caption text-[#1D4E35]">Documento indicizzato</p>
        <h2 className="text-xl font-semibold text-gray-900">{formatArticleLabel(group.source_file)}</h2>
        <p className="text-xs text-gray-400">{group.source_file}</p>
      </div>
      {group.chunks.map((chunk, i) => (
        <div key={i} className="space-y-1">
          {chunk.section_title ? (
            <h3 className="text-sm font-semibold uppercase tracking-wide text-[#1D4E35]">
              {chunk.section_title}
            </h3>
          ) : null}
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-gray-700">{chunk.excerpt}</p>
        </div>
      ))}
    </div>
  );
}

type WikiSupportConversationsPanelProps = {
  conversationId: string | null;
  conversations: WikiConversationSummary[];
  loadConversation: (targetConversationId: string) => Promise<void>;
};

export function WikiSupportConversationsPanel({ conversationId, conversations, loadConversation }: WikiSupportConversationsPanelProps) {
  return (
    <article className="panel-card">
      <div className="mb-5 rounded-2xl border border-[#d9dfd4] bg-[#f7faf6] p-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <p className="label-caption text-[#1D4E35]">Supporto</p>
            <h3 className="mt-1 text-lg font-semibold text-gray-900">Hai un problema o ti serve una funzionalità?</h3>
            <p className="mt-1 text-sm text-gray-500">
              Trasforma una conversazione Wiki in una richiesta strutturata per supporto operativo, anomalie o bisogni di prodotto.
            </p>
          </div>
          <a
            href={`/wiki/support${conversationId ? `?conversation_id=${conversationId}` : ""}`}
            className="rounded-full border border-[#1D4E35] px-4 py-2 text-sm font-medium text-[#1D4E35] hover:bg-[#edf5ef]"
          >
            Apri pagina supporto
          </a>
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
            <p className="text-sm font-semibold text-emerald-900">Supporto operativo</p>
            <p className="mt-1 text-sm text-emerald-800">Per domande d’uso, processi o passi che il Wiki non riesce a chiarire del tutto.</p>
          </div>
          <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
            <p className="text-sm font-semibold text-amber-900">Problema o anomalia</p>
            <p className="mt-1 text-sm text-amber-800">Per comportamenti inattesi, errori di accesso o dati che non tornano.</p>
          </div>
          <div className="rounded-2xl border border-sky-200 bg-sky-50/70 p-4">
            <p className="text-sm font-semibold text-sky-900">Richiesta funzione</p>
            <p className="mt-1 text-sm text-sky-800">Per bisogni ricorrenti, migliorie e funzionalità mancanti da portare in roadmap.</p>
          </div>
        </div>
      </div>
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="label-caption text-[#1D4E35]">Conversazioni</p>
          <p className="mt-1 text-sm text-gray-500">Thread recenti del Wiki Agent.</p>
        </div>
        <span className="rounded-full bg-[#f3f7f0] px-2.5 py-1 text-[11px] font-semibold text-[#1D4E35]">
          {conversations.length} thread
        </span>
      </div>
      <div className="mt-4 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
        {conversations.length > 0 ? conversations.map((conversation) => (
          <button
            key={conversation.id}
            type="button"
            onClick={() => void loadConversation(conversation.id)}
            className={cn(
              "rounded-xl border px-3 py-3 text-left text-sm transition",
              conversation.id === conversationId
                ? "border-[#1D4E35] bg-[#f8fbf8]"
                : "border-gray-200 bg-white hover:border-[#1D4E35]/30"
            )}
          >
            <p className="truncate font-medium text-gray-900">{conversation.title}</p>
            <p className="mt-1 text-xs text-gray-500">
              {conversation.message_count} messaggi
              {conversation.context_article ? ` · ${formatArticleLabel(conversation.context_article)}` : ""}
            </p>
          </button>
        )) : <p className="text-sm text-gray-400">Nessuna conversazione salvata.</p>}
      </div>
    </article>
  );
}

type WikiArticleIndexPanelProps = {
  articles: WikiArticleGroup[];
  filteredArticles: WikiArticleGroup[];
  articleQuery: string;
  setArticleQuery: Dispatch<SetStateAction<string>>;
  loadingArticles: boolean;
  selected: WikiArticleGroup | null;
  setSelected: Dispatch<SetStateAction<WikiArticleGroup | null>>;
};

export function WikiArticleIndexPanel({ articles, filteredArticles, articleQuery, setArticleQuery, loadingArticles, selected, setSelected }: WikiArticleIndexPanelProps) {
  return (
    <article className="panel-card h-[calc(100vh-12rem)] min-h-[32rem] p-0 xl:sticky xl:top-4">
      <div className="border-b border-gray-100 px-5 py-4">
        <p className="label-caption text-[#1D4E35]">Indice</p>
        <h3 className="mt-1 text-sm font-semibold text-gray-900">Documenti indicizzati</h3>
        <p className="mt-1 text-xs text-gray-400">
          {filteredArticles.length} di {articles.length} documenti visibili
        </p>
        <div className="mt-3">
          <input
            value={articleQuery}
            onChange={(e) => setArticleQuery(e.target.value)}
            placeholder="Filtra documenti..."
            className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm text-gray-700 outline-none transition focus:border-[#1D4E35] focus:ring-2 focus:ring-[#1D4E35]/10"
          />
        </div>
      </div>
      {loadingArticles ? <p className="p-5 text-sm text-gray-400">Caricamento...</p> : null}
      {!loadingArticles && filteredArticles.length === 0 ? (
        articles.length === 0 ? (
          <div className="space-y-2 px-5 py-5 text-sm text-gray-500">
            <p>Nessun articolo indicizzato.</p>
            <p>
              Esegui <code className="rounded bg-gray-100 px-1.5 py-0.5 text-xs">make wiki-index</code> per
              popolare la wiki.
            </p>
          </div>
        ) : (
          <div className="px-5 py-5 text-sm text-gray-500">
            Nessun documento corrisponde al filtro corrente.
          </div>
        )
      ) : null}
      <div className="h-[calc(100%-7.75rem)] overflow-y-auto p-3">
        <nav className="grid gap-2 sm:grid-cols-2">
          {filteredArticles.map((article) => (
            <button
              key={article.source_file}
              onClick={() => setSelected(article)}
              className={cn(
                "w-full rounded-xl border px-3 py-3 text-left text-sm transition-colors",
                selected?.source_file === article.source_file
                  ? "border-[#1D4E35] bg-[#1D4E35] text-white"
                  : "border-[#dfe7e1] bg-white text-gray-700 hover:bg-[#f8fbf8]"
              )}
              title={article.source_file}
            >
              <span className="block truncate font-medium">{formatArticleLabel(article.source_file)}</span>
              <span
                className={cn(
                  "mt-1 block text-xs",
                  selected?.source_file === article.source_file ? "text-white/70" : "text-gray-400"
                )}
              >
                {article.chunks.length} estratti
              </span>
              <span
                className={cn(
                  "mt-1 block truncate text-[11px]",
                  selected?.source_file === article.source_file ? "text-white/65" : "text-gray-350"
                )}
              >
                {article.source_file}
              </span>
            </button>
          ))}
        </nav>
      </div>
    </article>
  );
}

export function WikiArticleContentPanel({ selected }: { selected: WikiArticleGroup | null }) {
  return (
    <article className="panel-card h-[calc(100vh-28rem)] min-h-[22rem] min-w-0">
      <div className="border-b border-gray-100 pb-4">
        <p className="label-caption text-[#1D4E35]">Contenuto</p>
        <h3 className="mt-1 text-sm font-semibold text-gray-900">
          {selected ? formatArticleLabel(selected.source_file) : "Documento"}
        </h3>
      </div>

      <div className="mt-5 h-[calc(100%-4rem)]">
        {selected ? (
          <div className="h-full overflow-y-auto pr-1">
            <ArticleContent group={selected} />
          </div>
        ) : (
          <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-gray-200 bg-[#fafaf7] text-sm text-gray-400">
            Seleziona un documento dall&apos;indice per vedere il contenuto.
          </div>
        )}
      </div>
    </article>
  );
}

export function WikiPageHeaderCard({ articles, messages }: { articles: WikiArticleGroup[]; messages: WikiChatMessage[] }) {
  return (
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
  );
}

export function WikiMyRequestsPanel({ myRequests }: { myRequests: WikiRequest[] }) {
  return (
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
  );
}
