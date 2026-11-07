"use client";

import Link from "next/link";

import {
  OperazioniBreadcrumb,
  OperazioniCollectionHero,
  OperazioniHeroNotice,
} from "@/components/operazioni/collection-layout";
import { ImportWhiteModal } from "@/components/operazioni/import-white-modal";
import { OperazioniModulePage } from "@/components/operazioni/operazioni-module-page";
import { GridIcon } from "@/components/ui/icons";

import { createCruscottoActions } from "./cruscotto-actions";
import { CruscottoFiltersPanel, CruscottoListPanel, CruscottoMetricStrip, CruscottoStatsPanel } from "./cruscotto-sections";
import { useCruscottoDashboardLoad, useCruscottoState, type DashboardItem, type SortKey } from "./use-cruscotto-state";

const SORT_VALUE_GETTERS: Record<SortKey, (item: DashboardItem) => string | number> = {
  code: (item) => item.external_code ?? item.report_number,
  status: (item) => item.status,
  title: (item) => item.title,
  area: (item) => item.area_code ?? "",
  reporter: (item) => item.reporter_name ?? "",
  created_at: (item) => item.created_at ?? "",
  events_count: (item) => item.events_count,
  completion_time_minutes: (item) => item.completion_time_minutes ?? -1,
};

function SegnalazioniCruscottoContent() {
  const s = useCruscottoState();
  useCruscottoDashboardLoad(s);

  const items = [...(s.data?.items ?? [])].sort((left, right) => {
    const getSortValue = SORT_VALUE_GETTERS[s.sortKey];
    const leftValue = getSortValue(left);
    const rightValue = getSortValue(right);

    if (leftValue < rightValue) {
      return s.sortDirection === "asc" ? -1 : 1;
    }
    if (leftValue > rightValue) {
      return s.sortDirection === "asc" ? 1 : -1;
    }
    return 0;
  });

  const actions = createCruscottoActions(s);

  return (
    <div className="page-stack">
      <OperazioniBreadcrumb
        items={[
          { label: "Operazioni", href: "/operazioni" },
          { label: "Segnalazioni", href: "/operazioni/segnalazioni" },
          { label: "Cruscotto" },
        ]}
      />

      <OperazioniCollectionHero
        eyebrow="Cruscotto segnalazioni"
        icon={<GridIcon className="h-3.5 w-3.5" />}
        title="Vista operativa per verificare carico, aree, tempi e sotto-azioni delle segnalazioni White."
        description="Il cruscotto consolida import Excel, triage delle segnalazioni e timeline tecnica in un’unica pagina pensata per il presidio quotidiano."
      >
        {s.error ? (
          <OperazioniHeroNotice title="Caricamento non riuscito" description={s.error} tone="danger" />
        ) : (
          <OperazioniHeroNotice
            title="Quadro operativo"
            description={`${s.data?.aggregates.total_with_events ?? 0} segnalazioni con sotto-azioni, ${s.data?.aggregates.total_without_events ?? 0} senza avanzamenti registrati.`}
          />
        )}
        <div className="flex flex-wrap gap-3">
          <button className="btn-primary" type="button" onClick={() => s.setImportOpen(true)}>
            Importa Excel White
          </button>
          <Link href="/operazioni/segnalazioni" className="btn-secondary">
            Torna alla lista base
          </Link>
        </div>
      </OperazioniCollectionHero>

      <CruscottoMetricStrip data={s.data} setSelectedStatuses={s.setSelectedStatuses} applySingleStatus={actions.applySingleStatus} />

      <CruscottoFiltersPanel {...s} {...actions} items={items} />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.45fr),360px]">
        <CruscottoListPanel {...s} {...actions} items={items} />

        <CruscottoStatsPanel data={s.data} />
      </div>

      <ImportWhiteModal
        open={s.importOpen}
        onClose={(didImport) => {
          s.setImportOpen(false);
          if (didImport) {
            s.setPage(1);
            s.setReloadToken((current) => current + 1);
          }
        }}
      />
    </div>
  );
}

export default function SegnalazioniCruscottoPage() {
  return (
    <OperazioniModulePage
      title="Cruscotto segnalazioni"
      description="Vista operativa arricchita per import White, filtri avanzati e timeline delle sotto-azioni."
      breadcrumb="Cruscotto"
    >
      {() => <SegnalazioniCruscottoContent />}
    </OperazioniModulePage>
  );
}
