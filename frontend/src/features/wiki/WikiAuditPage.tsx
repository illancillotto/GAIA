"use client";

import { EmptyState } from "@/components/ui/empty-state";
import { SearchIcon } from "@/components/ui/icons";
import { WikiAuditDetailPanel } from "./WikiAuditDetailPanel";
import { useWikiAuditColumns, WikiAuditHero, WikiAuditKpiSections, WikiAuditRegistryPanel } from "./WikiAuditPageSections";
import { useWikiAuditPageData } from "./useWikiAuditPageData";

export function WikiAuditPage() {
  const audit = useWikiAuditPageData();
  const columns = useWikiAuditColumns();

  if (audit.error && !audit.isLoading && audit.items.length === 0) {
    return (
      <EmptyState
        icon={SearchIcon}
        title="Audit Wiki non disponibile"
        description={audit.error}
      />
    );
  }

  return (
    <div className="space-y-6">
      <WikiAuditHero {...audit} />
      <WikiAuditKpiSections {...audit} />

      <section className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <WikiAuditRegistryPanel {...audit} columns={columns} />
        <WikiAuditDetailPanel {...audit} />
      </section>

      {audit.error ? (
        <article className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {audit.error}
        </article>
      ) : null}

    </div>
  );
}
