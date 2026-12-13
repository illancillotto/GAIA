"use client";

import { ProtectedPage } from "@/components/app/protected-page";
import { getStoredAccessToken } from "@/lib/auth";
import { downloadMeStraordinariPeriodRequest } from "@/lib/me-straordinari-api";
import type { MeStraordinariPeriodPreviewResponse } from "@/lib/me-straordinari-api";
import { errorMessageOr } from "@/lib/presentation";

import type { DraftItem } from "./draft-items-panel";
import { PeriodModuleContent, PeriodModuleHeader } from "./period-module-card";
import { monthStartFromValue, useDraftItemsSummary, useStraordinariPeriodState } from "./use-me-straordinari-period";

function buildFilename(preview: MeStraordinariPeriodPreviewResponse, format: "xlsx" | "pdf"): string {
  const month = preview.period_start.slice(0, 7);
  return `richiesta-straordinari-${month}.${format}`;
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function HeroSummary({ selectedMinutesLabel }: { selectedMinutesLabel: string }) {
  return (
    <article className="rounded-[28px] border border-emerald-100 bg-gradient-to-br from-[#F3FAF0] via-white to-[#FFF7E8] p-6 shadow-sm">
      <p className="section-kicker">Self-service operatore</p>
      <div className="mt-3 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="text-2xl font-semibold text-emerald-950">Modulo richiesta straordinari</h2>
          <p className="mt-2 max-w-3xl text-sm text-gray-600">
            Il modulo usa il template ufficiale <span className="font-semibold">Straordinari.xlsx</span>. Seleziona uno dei mesi con dati Presenze e puoi correggere le motivazioni prima
            di scaricare il file.
          </p>
        </div>
        <div className="rounded-2xl border border-white/80 bg-white/80 px-4 py-3 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-gray-400">Totale selezionato</p>
          <p className="mt-1 text-2xl font-semibold text-emerald-950">{selectedMinutesLabel}</p>
        </div>
      </div>
    </article>
  );
}

export default function MeStraordinariPage() {
  const period = useStraordinariPeriodState();

  const summary = useDraftItemsSummary(period.draftItems, period.preview, period.selectedMonth, period.pauseFilter);

  function updateDraftItem(recordId: string, patch: Partial<DraftItem>) {
    period.setDraftItems((current) => current.map((candidate) => (candidate.recordId === recordId ? { ...candidate, ...patch } : candidate)));
  }

  async function handleDownload(format: "xlsx" | "pdf") {
    const token = getStoredAccessToken();
    if (!token) {
      period.setError("Sessione non disponibile. Effettua il login.");
      return;
    }
    /* v8 ignore next 4 -- defensive guard; action buttons are disabled with no selected rows. */
    if (summary.selectedItems.length === 0) {
      period.setError("Seleziona almeno una giornata da includere nel modulo.");
      return;
    }

    period.setIsDownloading(format);
    period.setError(null);
    period.setSuccess(null);
    try {
      const blob = await downloadMeStraordinariPeriodRequest(token, format, {
        items: summary.selectedItems.map((item) => ({
          record_id: item.recordId,
          motivation: item.motivation,
        })),
      }, monthStartFromValue(period.selectedMonth));
      // Invariant: selected rows exist only after a preview load (setPreview and setDraftItems run together).
      downloadBlob(blob, buildFilename(period.preview!, format));
      period.setSuccess(format === "pdf" ? "PDF generato. Se la conversione non e disponibile usa il file Excel." : "Excel generato: puoi stamparlo o inoltrarlo al caposettore.");
    } catch (downloadError) {
      period.setError(errorMessageOr(downloadError, "Errore generazione modulo straordinari"));
    } finally {
      period.setIsDownloading(null);
    }
  }

  return (
    <ProtectedPage
      title="Richiesta straordinari"
      description="Compila le motivazioni, genera il modulo e invialo al tuo caposettore."
      breadcrumb="La mia attività"
      requiredModule="presenze"
    >
      <section className="page-body space-y-6">
        <HeroSummary selectedMinutesLabel={summary.selectedMinutesLabel} />

        {period.error ? <p className="rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{period.error}</p> : null}
        {period.success ? <p className="rounded-2xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">{period.success}</p> : null}

        <article className="rounded-[24px] border border-gray-100 bg-white p-5 shadow-sm">
          <PeriodModuleHeader
            isDownloading={period.isDownloading}
            isLoading={period.isLoading}
            monthOptions={summary.monthOptions}
            onDownload={(format) => void handleDownload(format)}
            onMonthChange={period.setSelectedMonth}
            preview={period.preview}
            selectedItemsCount={summary.selectedItems.length}
            selectedMonth={period.selectedMonth}
          />

          <PeriodModuleContent
            adjustedItemsCount={summary.adjustedItemsCount}
            alignedItemsCount={summary.alignedItemsCount}
            draftItems={period.draftItems}
            isLoading={period.isLoading}
            items={summary.visibleDraftItems}
            onPauseFilterChange={period.setPauseFilter}
            onUpdate={updateDraftItem}
            pauseFilter={period.pauseFilter}
            selectedMonth={period.selectedMonth}
          />
        </article>
      </section>
    </ProtectedPage>
  );
}
