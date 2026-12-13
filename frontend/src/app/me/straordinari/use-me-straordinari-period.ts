import { useEffect, useMemo, useState } from "react";

import { getStoredAccessToken } from "@/lib/auth";
import { previewMeStraordinariPeriodRequest } from "@/lib/me-straordinari-api";
import type { MeStraordinariPeriodPreviewResponse } from "@/lib/me-straordinari-api";
import { errorMessageOr } from "@/lib/presentation";
import type { MeStraordinariPreviewItem } from "@/types/api";

import { formatDurationLabel, isAlignedToPostPauseBand, matchesPauseFilter } from "./draft-items-panel";
import type { DraftItem, PauseFilter } from "./draft-items-panel";

function currentMonthValue(reference = new Date()): string {
  return `${reference.getFullYear()}-${String(reference.getMonth() + 1).padStart(2, "0")}`;
}

export function monthStartFromValue(value: string): string {
  return `${value}-01`;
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

export function useStraordinariPeriodState() {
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

  return {
    selectedMonth,
    setSelectedMonth,
    preview,
    draftItems,
    setDraftItems,
    isLoading,
    isDownloading,
    setIsDownloading,
    pauseFilter,
    setPauseFilter,
    error,
    setError,
    success,
    setSuccess,
  };
}

export function useDraftItemsSummary(draftItems: DraftItem[], preview: MeStraordinariPeriodPreviewResponse | null, selectedMonth: string, pauseFilter: PauseFilter) {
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

  return {
    selectedItems,
    adjustedItemsCount,
    alignedItemsCount,
    monthOptions,
    visibleDraftItems,
    selectedMinutesLabel,
  };
}
