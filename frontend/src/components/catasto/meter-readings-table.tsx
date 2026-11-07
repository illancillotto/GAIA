"use client";

import { AlertBanner } from "@/components/ui/alert-banner";

import { MeterReadingDetailDrawer } from "./meter-reading-detail-drawer";
import { createMeterReadingsActions } from "./meter-readings-actions";
import { MeterReadingsConsole } from "./meter-readings-console";
import { QUICK_FILTERS, VALIDATION_FILTERS } from "./meter-readings-filters";
import { RECORD_TAB_VIEWS } from "./meter-readings-record-tab-views";
import { MeterReadingsFilterBar, MeterReadingsMetrics, MeterReadingsResults } from "./meter-readings-sections";
import {
  meterReadingsCounts,
  useMeterReadingsFilterInit,
  useMeterReadingsLoad,
  useMeterReadingsState,
  type MeterReadingsState,
} from "./use-meter-readings-state";

function hasActiveMeterFilters(s: MeterReadingsState): boolean {
  return Boolean(
    s.distrettoId ||
      s.puntoConsegna.trim() ||
      s.matricola.trim() ||
      s.codiceFiscale.trim() ||
      s.quickFilter !== "all" ||
      s.operationalFilter !== "all" ||
      s.validationFilter !== "all" ||
      s.recordTab !== "meter",
  );
}

export function MeterReadingsTable({ subjectId }: { subjectId?: string }) {
  const s = useMeterReadingsState();
  useMeterReadingsFilterInit(s);
  useMeterReadingsLoad(s, subjectId);
  const actions = createMeterReadingsActions(s, subjectId);

  const counts = meterReadingsCounts(s.data);
  const activityCount = s.operationalFilter === "activities" ? counts.totalCount : counts.operationalCounts.activities;
  const dismissedCount = s.operationalFilter === "dismissed" ? counts.totalCount : counts.operationalCounts.dismissed;
  const hasActiveFilters = hasActiveMeterFilters(s);
  const tabView = RECORD_TAB_VIEWS[s.recordTab];
  const activeQuickFilter = QUICK_FILTERS.find((filter) => filter.id === s.quickFilter);

  return (
    <div className="space-y-5">
      <MeterReadingsConsole
        {...s}
        subjectId={subjectId}
        hasActiveFilters={hasActiveFilters}
        activeQuickFilter={activeQuickFilter}
        resetFilters={actions.resetFilters}
      />

      {s.error ? (
        <AlertBanner variant="danger" title="Errore caricamento">
          {s.error}
        </AlertBanner>
      ) : null}

      <MeterReadingsMetrics
        {...s}
        {...counts}
        subjectId={subjectId}
        tabView={tabView}
        activityCount={activityCount}
        dismissedCount={dismissedCount}
      />

      <div className="overflow-hidden rounded-[2rem] border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 px-5 py-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="section-title">{subjectId ? "Letture collegate al soggetto" : tabView.title}</p>
              <p className="section-copy">
                {s.isInitializing || s.loading ? "Caricamento in corso…" : tabView.description}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {hasActiveFilters ? (
                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">Filtri attivi</span>
              ) : null}
              {s.quickFilter !== "all" ? (
                <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-medium text-emerald-800">
                  {activeQuickFilter?.label}
                </span>
              ) : null}
              {s.validationFilter !== "all" ? (
                <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-800">
                  {VALIDATION_FILTERS.find((filter) => filter.id === s.validationFilter)?.label}
                </span>
              ) : null}
            </div>
          </div>
          <MeterReadingsFilterBar {...s} {...counts} subjectId={subjectId} tabView={tabView} />
        </div>

        <MeterReadingsResults
          {...s}
          {...counts}
          subjectId={subjectId}
          tabView={tabView}
          openDetail={actions.openDetail}
        />
      </div>

      <MeterReadingDetailDrawer
        reading={s.detail}
        onClose={() => s.setDetail(null)}
        onUpdated={(reading) => {
          s.setDetail(reading);
          void actions.refreshReadings();
        }}
      />
    </div>
  );
}
