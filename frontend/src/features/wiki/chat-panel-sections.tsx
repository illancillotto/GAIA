import { cn } from "@/lib/cn";
import { EvidenceBadge, ModeBadge, ToolCallBadge } from "./message-metadata";
import type { WikiChatMessage } from "./types";

type ChatScope = "article" | "codebase";
type SupportIntent = "help_request" | "bug_report" | "feature_request";

const SCOPE_OPTIONS: ReadonlyArray<{ value: ChatScope; label: string }> = [
  { value: "article", label: "Documento selezionato" },
  { value: "codebase", label: "Intera codebase" },
];

const QUICK_REQUESTS: ReadonlyArray<{ intent: SupportIntent; label: string; className: string }> = [
  {
    intent: "help_request",
    label: "Chiedi supporto",
    className:
      "rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800 hover:bg-emerald-100",
  },
  {
    intent: "bug_report",
    label: "Segnala problema",
    className:
      "rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100",
  },
  {
    intent: "feature_request",
    label: "Richiedi funzionalità",
    className:
      "rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-800 hover:bg-sky-100",
  },
];

export function ChatScopeHeader({
  scope,
  contextArticle,
  onScopeChange,
}: {
  scope: ChatScope;
  contextArticle: string | undefined;
  onScopeChange: (scope: ChatScope) => void;
}) {
  return (
    <div className="border-b border-gray-100 pb-4">
      <p className="label-caption text-[#1D4E35]">Assistente</p>
      <p className="mt-1 text-sm font-semibold text-gray-900">Chat documentale</p>
      <div className="mt-3 inline-flex rounded-xl border border-gray-200 bg-[#f7f8f5] p-1">
        {SCOPE_OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => onScopeChange(option.value)}
            className={cn(
              "rounded-lg px-3 py-1.5 text-xs font-medium transition",
              scope === option.value ? "bg-white text-[#1D4E35] shadow-sm" : "text-gray-500 hover:text-gray-700"
            )}
          >
            {option.label}
          </button>
        ))}
      </div>
      {scope === "codebase" ? (
        <p className="mt-1 text-xs text-gray-500">Ricerca su documentazione e codice indicizzati.</p>
      ) : contextArticle ? (
        <p className="mt-1 truncate text-xs text-gray-500">Contesto: {contextArticle}</p>
      ) : null}
    </div>
  );
}

export function ChatMessageItem({
  msg,
  onQuickRequest,
  onOpenSupport,
}: {
  msg: WikiChatMessage;
  onQuickRequest: (intent: SupportIntent, answer: string) => void;
  onOpenSupport: (intent: SupportIntent, answer: string) => void;
}) {
  return (
    <div className={cn("flex flex-col gap-1", msg.role === "user" ? "items-end" : "items-start")}>
      <div
        className={cn(
          "max-w-[90%] rounded-2xl px-3 py-2 text-sm leading-relaxed",
          msg.role === "user"
            ? "rounded-br-sm bg-[#1D4E35] text-white"
            : "rounded-bl-sm bg-gray-100 text-gray-900"
        )}
      >
        {msg.content}
      </div>
      {msg.role === "assistant" ? (
        <>
          <div className="flex max-w-[90%] flex-wrap gap-1 px-1">
            <ModeBadge mode={msg.mode} />
            {msg.tool_calls?.map((toolCall, index) => (
              <ToolCallBadge key={`${toolCall.tool_name}-${index}`} toolCall={toolCall} />
            ))}
          </div>
          {msg.sources && msg.sources.length > 0 ? (
            <div className="flex flex-wrap gap-1 px-1">
              {msg.sources.map((s, i) => (
                <span
                  key={i}
                  className="rounded border border-green-200 bg-green-50 px-1.5 py-0.5 text-xs text-green-700"
                >
                  {s.source_file.split("/").pop()}
                </span>
              ))}
            </div>
          ) : null}
          {msg.evidences && msg.evidences.length > 0 ? (
            <div className="grid max-w-[90%] gap-1.5 px-1">
              {msg.evidences.map((evidence, index) => (
                <EvidenceBadge key={`${evidence.source_key}-${index}`} evidence={evidence} />
              ))}
            </div>
          ) : null}
          {msg.found === false ? (
            <div className="ml-1 flex max-w-[90%] flex-wrap gap-2 pt-1">
              {QUICK_REQUESTS.map((request) => (
                <button
                  key={request.intent}
                  onClick={() => onQuickRequest(request.intent, msg.content)}
                  className={request.className}
                >
                  {request.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => onOpenSupport("help_request", msg.content)}
                className="rounded-full border border-gray-200 bg-white px-2.5 py-1 text-xs font-medium text-gray-700 hover:border-[#1D4E35] hover:text-[#1D4E35]"
              >
                Apri supporto completo
              </button>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
