"use client";

import { EmptyState } from "@/components/ui/empty-state";
import { SearchIcon } from "@/components/ui/icons";
import type { WikiSupportCluster, WikiSupportInsight } from "@/types/api";

function insightTone(value: WikiSupportInsight["severity"]): string {
  if (value === "critical") return "border-rose-200 bg-rose-50 text-rose-900";
  if (value === "warning") return "border-amber-200 bg-amber-50 text-amber-950";
  return "border-sky-200 bg-sky-50 text-sky-950";
}

function ClusterStatBox({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white px-3 py-3">
      <p className="text-[11px] uppercase tracking-[0.18em] text-gray-400">{label}</p>
      <p className="mt-2 text-xl font-semibold text-gray-900">{value}</p>
    </div>
  );
}

export function WikiSupportAnalyticsInsights({ insights }: { insights: WikiSupportInsight[] }) {
  return (
    <section className="rounded-[28px] border border-[#e3e6dc] bg-white p-5 shadow-sm">
      <div className="space-y-2">
        <p className="text-sm font-semibold text-[#223d30]">Insight automatici</p>
        <p className="text-sm text-[#5f6e67]">
          Segnali già interpretati per admin e prodotto: dove il Wiki non copre, dove il supporto si ripete e dove conviene intervenire prima.
        </p>
      </div>
      <div className="mt-4 grid gap-3 xl:grid-cols-2">
        {insights.length > 0 ? (
          insights.map((insight) => (
            <article key={`${insight.insight_type}-${insight.title}`} className={`rounded-2xl border p-4 shadow-sm ${insightTone(insight.severity)}`}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold">{insight.title}</p>
                  <p className="mt-1 text-xs opacity-80">
                    {insight.metric_value != null ? `Segnale: ${String(insight.metric_value)}` : "Segnale qualitativo"}
                  </p>
                </div>
                <span className="rounded-full border border-current/15 bg-white/60 px-2 py-1 text-[11px] uppercase tracking-[0.18em]">
                  {insight.severity}
                </span>
              </div>
              <p className="mt-3 text-sm leading-relaxed opacity-90">{insight.description}</p>
              {insight.related_key ? (
                <p className="mt-3 text-xs opacity-80">
                  Riferimento: <span className="font-medium">{insight.related_key}</span>
                </p>
              ) : null}
              {insight.action_hint ? (
                <div className="mt-4 rounded-xl border border-current/10 bg-white/60 px-3 py-3 text-sm">
                  <span className="font-medium">Azione consigliata:</span> {insight.action_hint}
                </div>
              ) : null}
            </article>
          ))
        ) : (
          <EmptyState icon={SearchIcon} title="Insight non disponibili" description="Non ci sono abbastanza segnali per sintetizzare suggerimenti automatici nella finestra selezionata." />
        )}
      </div>
    </section>
  );
}

export function WikiSupportAnalyticsClusters({
  clusters,
  humanizeRequestType,
  humanizeModule,
}: {
  clusters: WikiSupportCluster[];
  humanizeRequestType: (value: string | null | undefined) => string;
  humanizeModule: (value: string | null | undefined) => string;
}) {
  return (
    <section className="rounded-[28px] border border-[#e3e6dc] bg-white p-5 shadow-sm">
      <div className="space-y-2">
        <p className="text-sm font-semibold text-[#223d30]">Cluster richieste</p>
        <p className="text-sm text-[#5f6e67]">
          Raggruppamento pragmatico per deduplica, modulo, pagina e lessico ricorrente. Serve a capire dove il Wiki e il prodotto generano attrito ripetuto.
        </p>
      </div>
      <div className="mt-4 grid gap-3 xl:grid-cols-2">
        {clusters.length > 0 ? (
          clusters.map((cluster) => (
            <article key={cluster.cluster_key} className="rounded-2xl border border-gray-200 bg-[#fafbf8] p-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-[#1D4E35]">{cluster.title}</p>
                  <p className="mt-1 text-xs text-gray-500">
                    {humanizeRequestType(cluster.request_type)}
                    {cluster.module_key ? ` · ${humanizeModule(cluster.module_key)}` : ""}
                    {cluster.page_path ? ` · ${cluster.page_path}` : ""}
                  </p>
                </div>
                <span className="rounded-full border border-gray-200 bg-white px-2 py-1 text-[11px] text-gray-600">
                  {cluster.total_requests} casi
                </span>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-4">
                  <ClusterStatBox label="Aperti" value={cluster.open_requests} />
                  <ClusterStatBox label="Duplicati" value={cluster.duplicate_requests} />
                  <ClusterStatBox label="Utenti" value={cluster.affected_users} />
                  <ClusterStatBox label="Canonici" value={cluster.canonical_case_count} />
              </div>
              <div className="mt-4 space-y-2">
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gray-400">Esempi reali</p>
                {cluster.sample_questions.map((question) => (
                  <div key={`${cluster.cluster_key}-${question}`} className="rounded-xl border border-gray-100 bg-white px-3 py-2 text-sm text-gray-700">
                    {question}
                  </div>
                ))}
              </div>
            </article>
          ))
        ) : (
          <EmptyState icon={SearchIcon} title="Cluster non disponibili" description="Non ci sono abbastanza richieste per costruire gruppi utili nella finestra selezionata." />
        )}
      </div>
    </section>
  );
}
