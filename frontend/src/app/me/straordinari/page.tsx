"use client";

import { useEffect, useMemo, useState } from "react";
import type { ChangeEvent } from "react";

import { ProtectedPage } from "@/components/app/protected-page";
import { EmptyState } from "@/components/ui/empty-state";
import { DocumentIcon } from "@/components/ui/icons";
import { getStoredAccessToken } from "@/lib/auth";
import { downloadMeStraordinariPeriodRequest, previewMeStraordinariPeriodRequest } from "@/lib/me-straordinari-api";
import type { MeStraordinariPeriodPreviewResponse } from "@/lib/me-straordinari-api";
import { errorMessageOr } from "@/lib/presentation";
import type { MeStraordinariPreviewItem } from "@/types/api";

import { DraftItemsPanel, formatDurationLabel, isAlignedToPostPauseBand, matchesPauseFilter } from "./draft-items-panel";
import type { DraftItem, PauseFilter } from "./draft-items-panel";

function currentMonthValue(reference = new Date()): string {
  return `${reference.getFullYear()}-${String(reference.getMonth() + 1).padStart(2, "0")}`;
}

function monthStartFromValue(value: string): string {
  return `${value}-01`;
}

function formatMonthLabel(value: string): string {
  return new Intl.DateTimeFormat("it-IT", { month: "long", year: "numeric" }).format(new Date(`${value}T00:00:00`));
}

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

function buildMonthOptions(preview: MeStraordinariPeriodPreviewResponse | null, selectedMonth: string): string[] {
  const values = new Set<string>([selectedMonth]);
  for (const month of preview?.available_months ?? []) {
    values.add(month.slice(0, 7));
  }
  return Array.from(values).sort((left, right) => right.localeCompare(left));
}

function draftItemFromPreviewItem(item: MeStraordinariPreviewItem): DraftItem {
  return {
    recordId: item.record_id,
    workDate: item.work_date,
    startTime: item.start_time,
    endTime: item.end_time,
    durationMinutes: item.duration_minutes,
    durationLabel: item.duration_label,
    originalDurationMinutes: item.original_duration_minutes ?? item.duration_minutes,
    pauseDeductionMinutes: item.pause_deduction_minutes ?? 0,
    lunchBreakMinutes: item.lunch_break_minutes ?? null,
    durationAdjustmentReason: item.duration_adjustment_reason ?? null,
    selected: true,
    motivation: item.motivation,
  };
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

function PeriodActions({
  isDownloading,
  isLoading,
  monthOptions,
  onDownload,
  onMonthChange,
  selectedItemsCount,
  selectedMonth,
}: {
  isDownloading: "xlsx" | "pdf" | null;
  isLoading: boolean;
  monthOptions: string[];
  onDownload: (format: "xlsx" | "pdf") => void;
  onMonthChange: (value: string) => void;
  selectedItemsCount: number;
  selectedMonth: string;
}) {
  const downloadsDisabled = isLoading || isDownloading != null || selectedItemsCount === 0;
  function handleMonthSelect(event: ChangeEvent<HTMLSelectElement>) {
    onMonthChange(event.target.value);
  }
  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="min-w-[220px] text-sm font-medium text-gray-700">
        Mese di riferimento
        <select className="form-control mt-1" value={selectedMonth} disabled={isLoading} onChange={handleMonthSelect}>
          {monthOptions.map((month) => (
            <option key={month} value={month}>
              {formatMonthLabel(month)}
            </option>
          ))}
        </select>
      </label>
      <button className="btn-secondary" type="button" onClick={() => onDownload("xlsx")} disabled={downloadsDisabled}>
        {isDownloading === "xlsx" ? "Genero Excel..." : "Scarica Excel"}
      </button>
      <button className="btn-primary" type="button" onClick={() => onDownload("pdf")} disabled={downloadsDisabled}>
        {isDownloading === "pdf" ? "Genero PDF..." : "Scarica PDF"}
      </button>
    </div>
  );
}

export default function MeStraordinariPage() {
  const [selectedMonth, setSelectedMonth] = useState(() => currentMonthValue());
  const [preview, setPreview] = useState<MeStraordinariPeriodPreviewResponse | null>(null);
  const [draftItems, setDraftItems] = useState<DraftItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isDownloading, setIsDownloading] = useState<"xlsx" | "pdf" | null>(null);
  const [pauseFilter, setPauseFilter] = useState<PauseFilter>("all");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    async function loadPreview() {
      const token = getStoredAccessToken();
      if (!token) {
        setError("Sessione non disponibile. Effettua il login.");
        setIsLoading(false);
        return;
      }
      setIsLoading(true);
      setSuccess(null);
      try {
        const result = await previewMeStraordinariPeriodRequest(token, monthStartFromValue(selectedMonth));
        setPreview(result);
        setDraftItems(result.items.map(draftItemFromPreviewItem));
        setError(null);
      } catch (loadError) {
        setError(errorMessageOr(loadError, "Errore caricamento richiesta straordinari"));
      } finally {
        setIsLoading(false);
      }
    }

    void loadPreview();
  }, [selectedMonth]);

  const selectedItems = useMemo(() => draftItems.filter((item) => item.selected), [draftItems]);
  const adjustedItemsCount = useMemo(() => draftItems.filter((item) => item.pauseDeductionMinutes > 0).length, [draftItems]);
  const alignedItemsCount = useMemo(() => draftItems.filter(isAlignedToPostPauseBand).length, [draftItems]);
  const monthOptions = useMemo(() => buildMonthOptions(preview, selectedMonth), [preview, selectedMonth]);
  const visibleDraftItems = useMemo(() => draftItems.filter((item) => matchesPauseFilter(item, pauseFilter)), [draftItems, pauseFilter]);
  const selectedMinutesLabel = useMemo(() => {
    if (!preview) return "00:00";
    const total = selectedItems.reduce((sum, item) => sum + item.durationMinutes, 0);
    return formatDurationLabel(total);
  }, [preview, selectedItems]);

  function updateDraftItem(recordId: string, patch: Partial<DraftItem>) {
    setDraftItems((current) => current.map((candidate) => (candidate.recordId === recordId ? { ...candidate, ...patch } : candidate)));
  }

  async function handleDownload(format: "xlsx" | "pdf") {
    const token = getStoredAccessToken();
    if (!token) {
      setError("Sessione non disponibile. Effettua il login.");
      return;
    }
    /* v8 ignore next 4 -- defensive guard; action buttons are disabled with no selected rows. */
    if (selectedItems.length === 0) {
      setError("Seleziona almeno una giornata da includere nel modulo.");
      return;
    }

    setIsDownloading(format);
    setError(null);
    setSuccess(null);
    try {
      const blob = await downloadMeStraordinariPeriodRequest(token, format, {
        items: selectedItems.map((item) => ({
          record_id: item.recordId,
          motivation: item.motivation,
        })),
      }, monthStartFromValue(selectedMonth));
      // Invariant: selected rows exist only after a preview load (setPreview and setDraftItems run together).
      downloadBlob(blob, buildFilename(preview!, format));
      setSuccess(format === "pdf" ? "PDF generato. Se la conversione non e disponibile usa il file Excel." : "Excel generato: puoi stamparlo o inoltrarlo al caposettore.");
    } catch (downloadError) {
      setError(errorMessageOr(downloadError, "Errore generazione modulo straordinari"));
    } finally {
      setIsDownloading(null);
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
        <HeroSummary selectedMinutesLabel={selectedMinutesLabel} />

        {error ? <p className="rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{error}</p> : null}
        {success ? <p className="rounded-2xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">{success}</p> : null}

        <article className="rounded-[24px] border border-gray-100 bg-white p-5 shadow-sm">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="section-kicker">Periodo modulo</p>
              {preview ? (
                <>
                  <h3 className="mt-1 text-xl font-semibold text-gray-900">{formatMonthLabel(preview.period_start)}</h3>
                  <p className="mt-1 text-sm text-gray-500">
                    {preview.collaborator.name} · matricola {preview.collaborator.employee_code}
                  </p>
                </>
              ) : (
                <h3 className="mt-1 text-xl font-semibold text-gray-900">Caricamento</h3>
              )}
            </div>
            <PeriodActions
              isDownloading={isDownloading}
              isLoading={isLoading}
              monthOptions={monthOptions}
              onDownload={(format) => void handleDownload(format)}
              onMonthChange={setSelectedMonth}
              selectedItemsCount={selectedItems.length}
              selectedMonth={selectedMonth}
            />
          </div>

          {isLoading ? (
            <p className="mt-6 text-sm text-gray-500">Caricamento giornate con straordinario...</p>
          ) : draftItems.length === 0 ? (
            <div className="mt-6">
              <EmptyState icon={DocumentIcon} title={`Nessuno straordinario per ${formatMonthLabel(selectedMonth)}`} description="Non risultano giornate candidate per compilare il modulo." />
            </div>
          ) : (
            <DraftItemsPanel
              adjustedItemsCount={adjustedItemsCount}
              alignedItemsCount={alignedItemsCount}
              items={visibleDraftItems}
              onPauseFilterChange={setPauseFilter}
              onUpdate={updateDraftItem}
              pauseFilter={pauseFilter}
            />
          )}
        </article>
      </section>
    </ProtectedPage>
  );
}
