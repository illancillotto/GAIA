import { Badge } from "@/components/ui/badge";
import type { ReactNode } from "react";
import type { WikiConversationContextLink, WikiToolAuditLog } from "@/types/api";
import { buildWikiContextHref } from "./context-links";
import { formatWikiAuditBoolean, formatWikiAuditCreatedAt, formatWikiAuditLatency } from "./audit-utils";
import type { WikiAuditPageData } from "./useWikiAuditPageData";
import { humanizeFallback, humanizeIntent, humanizeMode, humanizeModule, modeBadgeVariant, successBadgeVariant } from "./wiki-audit-format";

function detailOrSelected<K extends keyof WikiToolAuditLog>(selectedDetail: WikiToolAuditLog | null, selectedLog: WikiToolAuditLog, key: K) {
  return selectedDetail?.[key] ?? selectedLog[key];
}

function detailTextOrNd(selectedDetail: WikiToolAuditLog | null, key: "entity_key" | "entity_label" | "context_article" | "response_excerpt") {
  return selectedDetail?.[key] ?? "n/d";
}

function WikiAuditDetailField({ label, value, valueClassName = "font-medium text-gray-900" }: { label: string; value: ReactNode; valueClassName?: string }) {
  return (
    <div className="rounded-xl border border-gray-100 p-3">
      <p className="text-xs uppercase tracking-wide text-gray-400">{label}</p>
      <p className={`mt-1 ${valueClassName}`}>{value}</p>
    </div>
  );
}

type WikiAuditDetailContentProps = {
  selectedLog: WikiToolAuditLog;
  selectedDetail: WikiToolAuditLog | null;
  relatedLogs: WikiToolAuditLog[];
  resolvedContextLink: WikiConversationContextLink | null;
  detailHref: string | null;
  conversationHref: string | null;
  setSelectedLog: WikiAuditPageData["setSelectedLog"];
};

function WikiAuditDetailContent({ selectedLog, selectedDetail, relatedLogs, resolvedContextLink, detailHref, conversationHref, setSelectedLog }: WikiAuditDetailContentProps) {
  return (
    <div className="mt-4 space-y-3 text-sm">
      <div className="rounded-xl bg-[#f7f8f5] p-3">
        <p className="font-medium text-[#1D4E35]">{detailOrSelected(selectedDetail, selectedLog, "tool_name")}</p>
        <p className="mt-1 text-gray-600">{detailOrSelected(selectedDetail, selectedLog, "question_preview")}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Badge variant={modeBadgeVariant(detailOrSelected(selectedDetail, selectedLog, "mode"))}>
            {humanizeMode(detailOrSelected(selectedDetail, selectedLog, "mode"))}
          </Badge>
          <Badge variant="neutral">
            {humanizeIntent(detailOrSelected(selectedDetail, selectedLog, "intent"))}
          </Badge>
          <Badge variant={successBadgeVariant(detailOrSelected(selectedDetail, selectedLog, "success"))}>
            {formatWikiAuditBoolean(detailOrSelected(selectedDetail, selectedLog, "success"), "Successo", "Denied")}
          </Badge>
          <Badge variant={detailOrSelected(selectedDetail, selectedLog, "found") ? "info" : "warning"}>
            {formatWikiAuditBoolean(detailOrSelected(selectedDetail, selectedLog, "found"), "Found", "No match")}
          </Badge>
        </div>
        {detailHref ? (
          <a href={detailHref} className="mt-2 inline-flex text-xs font-medium text-[#1D4E35] underline underline-offset-2">
            {resolvedContextLink?.resolved ? "Apri record modulo" : "Apri contesto modulo"}
          </a>
        ) : null}
        {conversationHref ? (
          <a href={conversationHref} className="mt-2 ml-3 inline-flex text-xs font-medium text-[#1D4E35] underline underline-offset-2">
            Apri conversazione
          </a>
        ) : null}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <WikiAuditDetailField label="Utente" value={detailOrSelected(selectedDetail, selectedLog, "username")} />
        <WikiAuditDetailField label="Modulo" value={humanizeModule(detailOrSelected(selectedDetail, selectedLog, "module_key"))} />
        <WikiAuditDetailField label="Entity key" value={detailTextOrNd(selectedDetail, "entity_key")} valueClassName="break-all font-medium text-gray-900" />
        <WikiAuditDetailField label="Entity label" value={detailTextOrNd(selectedDetail, "entity_label")} />
        <WikiAuditDetailField label="Context article" value={detailTextOrNd(selectedDetail, "context_article")} valueClassName="break-all font-medium text-gray-900" />
        <WikiAuditDetailField label="Fallback reason" value={humanizeFallback(selectedDetail?.fallback_reason)} />
      </div>
      <WikiAuditDetailField label="Response excerpt" value={detailTextOrNd(selectedDetail, "response_excerpt")} valueClassName="text-gray-700" />
      <div className="grid gap-2 sm:grid-cols-2">
        <WikiAuditDetailField label="Lat. media tool call" value={formatWikiAuditLatency(detailOrSelected(selectedDetail, selectedLog, "latency_ms"))} />
        <WikiAuditDetailField label="Timestamp" value={formatWikiAuditCreatedAt(detailOrSelected(selectedDetail, selectedLog, "created_at"))} />
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <WikiAuditDetailField label="Docs sources" value={selectedDetail?.docs_source_count ?? 0} />
        <WikiAuditDetailField label="Evidences" value={selectedDetail?.evidence_count ?? 0} />
      </div>
      <div className="rounded-xl border border-gray-100 p-3">
        <p className="text-xs uppercase tracking-wide text-gray-400">Attività correlate</p>
        <div className="mt-2 space-y-2">
          {relatedLogs.length > 0 ? relatedLogs.map((item) => (
            <button
              key={item.id}
              type="button"
              className="flex w-full items-start justify-between rounded-xl bg-[#f7f8f5] px-3 py-2 text-left text-sm"
              onClick={() => setSelectedLog(item)}
            >
              <span className="min-w-0">
                <span className="block truncate font-medium text-[#1D4E35]">{item.tool_name}</span>
                <span className="block truncate text-gray-500">{item.question_preview}</span>
              </span>
              <span className="ml-3 whitespace-nowrap text-xs text-gray-400">{formatWikiAuditCreatedAt(item.created_at)}</span>
            </button>
          )) : <p className="text-sm text-gray-500">Nessun record correlato.</p>}
        </div>
      </div>
    </div>
  );
}

type WikiAuditDetailPanelProps = Pick<
  WikiAuditPageData,
  "selectedLog" | "selectedDetail" | "relatedLogs" | "resolvedContextLink" | "detailLoading" | "setSelectedLog"
>;

export function WikiAuditDetailPanel({ selectedLog, selectedDetail, relatedLogs, resolvedContextLink, detailLoading, setSelectedLog }: WikiAuditDetailPanelProps) {
  const detailHref = resolvedContextLink?.href ?? buildWikiContextHref(selectedDetail?.entity_key ?? selectedLog?.entity_key, selectedDetail?.module_key ?? selectedLog?.module_key);
  const conversationHref = selectedDetail?.conversation_id ? `/wiki?conversation=${selectedDetail.conversation_id}` : null;
  return (
    <aside className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gray-400">Drill-down</p>
      <h3 className="mt-1 text-lg font-semibold text-gray-900">Dettaglio tool call</h3>
      {!selectedLog ? (
        <p className="mt-3 text-sm text-gray-500">Seleziona una riga della tabella per vedere contesto, fallback e segnali operativi.</p>
      ) : detailLoading ? (
        <p className="mt-3 text-sm text-gray-500">Caricamento dettaglio audit...</p>
      ) : (
        <WikiAuditDetailContent
          selectedLog={selectedLog}
          selectedDetail={selectedDetail}
          relatedLogs={relatedLogs}
          resolvedContextLink={resolvedContextLink}
          detailHref={detailHref}
          conversationHref={conversationHref}
          setSelectedLog={setSelectedLog}
        />
      )}
    </aside>
  );
}
