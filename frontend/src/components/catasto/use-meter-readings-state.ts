import { useEffect, useState } from "react";

import { catastoListDistretti, catastoListMeterReadingImports, catastoListMeterReadings } from "@/lib/api/catasto";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr } from "@/lib/presentation";
import type { CatDistretto, CatMeterReading, CatMeterReadingListResponse } from "@/types/catasto";

import type { OperationalFilterId, QuickFilterId, RecordTabId, ValidationFilterId } from "./meter-readings-filters";

export type MeterReadingsState = ReturnType<typeof useMeterReadingsState>;

type MeterReadingsQueryFilters = Pick<
  MeterReadingsState,
  | "anno"
  | "distrettoId"
  | "puntoConsegna"
  | "matricola"
  | "codiceFiscale"
  | "quickFilter"
  | "operationalFilter"
  | "validationFilter"
  | "recordTab"
  | "page"
>;

function quickFilterSource(filter: QuickFilterId): string | undefined {
  if (filter === "excel") return "excel";
  if (filter === "mobile") return "mobile";
  return undefined;
}

// Query of the readings list, shared by the load effect and by refreshReadings (same keys, same order).
export function meterReadingsQuery(filters: MeterReadingsQueryFilters, subjectId: string | undefined) {
  return {
    anno: Number(filters.anno),
    distrettoId: filters.distrettoId || undefined,
    puntoConsegna: filters.puntoConsegna || undefined,
    matricola: filters.matricola || undefined,
    codiceFiscale: filters.codiceFiscale || undefined,
    subjectId: subjectId || undefined,
    hasWarnings: filters.quickFilter === "warnings",
    interventoDaEseguire: filters.quickFilter === "interventi",
    source: quickFilterSource(filters.quickFilter),
    recordTab: filters.recordTab,
    operationalFilter: filters.operationalFilter,
    validationFilter: filters.validationFilter,
    page: filters.page,
    pageSize: subjectId ? 200 : 100,
  };
}

export type MeterReadingsCounts = ReturnType<typeof meterReadingsCounts>;

// Counters of the current page, derived from the list response with the same fallbacks as before.
export function meterReadingsCounts(data: CatMeterReadingListResponse | null) {
  const totalCount = data?.total ?? 0;
  const totalMeterCount = data?.record_tab_counts?.meter ?? 0;
  const totalOtherCount = data?.record_tab_counts?.other ?? 0;
  const operationalCounts = {
    all: data?.operational_counts?.all ?? totalCount,
    unlinked: data?.operational_counts?.unlinked ?? 0,
    activities: data?.operational_counts?.activities ?? 0,
    dismissed: data?.operational_counts?.dismissed ?? 0,
    lowBattery: data?.operational_counts?.lowBattery ?? 0,
  };
  const validationCounts = {
    all: data?.validation_counts?.all ?? totalCount,
    valid: data?.validation_counts?.valid ?? 0,
    warning: data?.validation_counts?.warning ?? 0,
    error: data?.validation_counts?.error ?? 0,
  };
  const linkedCount = Math.max(totalCount - operationalCounts.unlinked, 0);
  const warningCount = validationCounts.warning;
  const totalPages = data ? Math.max(1, Math.ceil(data.total / Math.max(data.page_size, 1))) : 1;

  return {
    totalCount,
    totalMeterCount,
    totalOtherCount,
    operationalCounts,
    validationCounts,
    linkedCount,
    warningCount,
    totalPages,
  };
}

export function useMeterReadingsState() {
  const [data, setData] = useState<CatMeterReadingListResponse | null>(null);
  const [distretti, setDistretti] = useState<CatDistretto[]>([]);
  const [anno, setAnno] = useState("");
  const [annoOptions, setAnnoOptions] = useState<number[]>([]);
  const [distrettoId, setDistrettoId] = useState("");
  const [puntoConsegna, setPuntoConsegna] = useState("");
  const [matricola, setMatricola] = useState("");
  const [codiceFiscale, setCodiceFiscale] = useState("");
  const [quickFilter, setQuickFilter] = useState<QuickFilterId>("all");
  const [operationalFilter, setOperationalFilter] = useState<OperationalFilterId>("all");
  const [validationFilter, setValidationFilter] = useState<ValidationFilterId>("all");
  const [recordTab, setRecordTab] = useState<RecordTabId>("meter");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [isInitializing, setIsInitializing] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<CatMeterReading | null>(null);

  return {
    data,
    setData,
    distretti,
    setDistretti,
    anno,
    setAnno,
    annoOptions,
    setAnnoOptions,
    distrettoId,
    setDistrettoId,
    puntoConsegna,
    setPuntoConsegna,
    matricola,
    setMatricola,
    codiceFiscale,
    setCodiceFiscale,
    quickFilter,
    setQuickFilter,
    operationalFilter,
    setOperationalFilter,
    validationFilter,
    setValidationFilter,
    recordTab,
    setRecordTab,
    page,
    setPage,
    loading,
    setLoading,
    isInitializing,
    setIsInitializing,
    error,
    setError,
    detail,
    setDetail,
  };
}

// The setters come from useMeterReadingsState (useState setters, stable): they are the only deps added to the
// original empty array, so the filters are still initialized once.
export function useMeterReadingsFilterInit({
  setAnno,
  setAnnoOptions,
  setDistretti,
  setError,
  setIsInitializing,
}: MeterReadingsState) {
  useEffect(() => {
    async function initializeFilters() {
      const token = getStoredAccessToken();
      if (!token) return;

      try {
        setIsInitializing(true);
        setError(null);

        const currentYear = new Date().getFullYear();
        const [imports, currentYearResult, distrettiResult] = await Promise.all([
          catastoListMeterReadingImports(token),
          catastoListMeterReadings(token, { anno: currentYear, pageSize: 1 }),
          catastoListDistretti(token),
        ]);

        const importedYears = Array.from(new Set(imports.map((item) => item.anno))).sort((left, right) => right - left);
        const selectedYear = currentYearResult.total > 0 ? currentYear : importedYears[0] ?? currentYear;
        const nextOptions = importedYears.includes(selectedYear)
          ? importedYears
          : [selectedYear, ...importedYears].sort((left, right) => right - left);

        setAnnoOptions(nextOptions);
        setAnno(String(selectedYear));
        setDistretti(distrettiResult);
      } catch (e) {
        setError(errorMessageOr(e, "Inizializzazione filtri fallita"));
        const fallbackYear = new Date().getFullYear();
        setAnnoOptions([fallbackYear]);
        setAnno(String(fallbackYear));
      } finally {
        setIsInitializing(false);
      }
    }

    void initializeFilters();
  }, [setAnno, setAnnoOptions, setDistretti, setError, setIsInitializing]);
}

// setPage, setLoading, setError and setData come from useMeterReadingsState (useState setters, stable): they are
// the only deps added to the original arrays, which keep their values and order.
export function useMeterReadingsLoad(
  {
    anno,
    distrettoId,
    puntoConsegna,
    matricola,
    codiceFiscale,
    quickFilter,
    operationalFilter,
    validationFilter,
    recordTab,
    page,
    setPage,
    setLoading,
    setError,
    setData,
  }: MeterReadingsState,
  subjectId: string | undefined,
) {
  useEffect(() => {
    setPage(1);
  }, [anno, distrettoId, puntoConsegna, matricola, codiceFiscale, quickFilter, operationalFilter, validationFilter, recordTab, subjectId, setPage]);

  useEffect(() => {
    if (!anno) return;

    async function loadReadings() {
      const token = getStoredAccessToken();
      if (!token) return;

      try {
        setLoading(true);
        setError(null);
        const result = await catastoListMeterReadings(
          token,
          meterReadingsQuery(
            {
              anno,
              distrettoId,
              puntoConsegna,
              matricola,
              codiceFiscale,
              quickFilter,
              operationalFilter,
              validationFilter,
              recordTab,
              page,
            },
            subjectId,
          ),
        );
        setData(result);
      } catch (e) {
        setError(errorMessageOr(e, "Caricamento letture fallito"));
      } finally {
        setLoading(false);
      }
    }

    void loadReadings();
  }, [
    anno,
    distrettoId,
    puntoConsegna,
    matricola,
    codiceFiscale,
    quickFilter,
    operationalFilter,
    validationFilter,
    recordTab,
    page,
    subjectId,
    setLoading,
    setError,
    setData,
  ]);
}
