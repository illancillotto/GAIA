"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { getAvvisiBySubject } from "@/lib/ruolo-api";
import { catastoGetMeterReadingsBySubject, catastoListDistretti } from "@/lib/api/catasto";
import { getUtenzeSubjectPaymentNotices } from "@/lib/api";
import { errorMessageOr } from "@/lib/presentation";
import type { CatDistretto, CatMeterReading } from "@/types/catasto";
import type { AnagraficaPaymentNotice } from "@/types/api";
import type { RuoloAvvisoListItemResponse } from "@/types/ruolo";
import { parseNumeric } from "./number-format";
import { UtenzeMeterReadingYearCard } from "./utenze-meter-reading-year-card";
import { UtenzeMeterReadingsHero } from "./utenze-meter-readings-hero";
import {
  isManuallyValidated,
  readingConsumption,
  type YearSummary,
} from "./utenze-meter-readings-format";

type Props = {
  subjectId: string;
  token: string;
};

type SelectedCost = { source: YearSummary["costSource"]; cost: number | null };

const DISTRETTO_TARIFF_RULES = [
  {
    match: (distretto: CatDistretto | undefined) =>
      Boolean(distretto?.nome_distretto?.toLowerCase().includes("arborea") || distretto?.num_distretto === "25"),
    euroPerMc: 0.012,
    multiplier: 1.24,
    label: "Arborea",
  },
] as const;

function settledValueOr<T>(result: PromiseSettledResult<T>, fallback: T): T {
  return result.status === "fulfilled" ? result.value : fallback;
}

function buildRoleCostByYear(avvisi: RuoloAvvisoListItemResponse[]): Map<number, number> {
  const yearly = new Map<number, number>();
  for (const item of avvisi) {
    const amount = item.importo_totale_0985;
    if (item.anno_tributario == null || amount == null) continue;
    yearly.set(item.anno_tributario, (yearly.get(item.anno_tributario) ?? 0) + amount);
  }
  return yearly;
}

function buildNoticeCostByYear(notices: AnagraficaPaymentNotice[]): Map<number, number> {
  const yearly = new Map<number, number>();
  for (const item of notices) {
    const year = Number(item.anno);
    const amount = parseNumeric(item.importo_carico);
    if (!Number.isFinite(year) || amount == null) continue;
    yearly.set(year, (yearly.get(year) ?? 0) + amount);
  }
  return yearly;
}

function readingTimestamp(item: CatMeterReading): number {
  return item.data_lettura ? new Date(item.data_lettura).getTime() : 0;
}

function buildYearSummaries(
  readings: CatMeterReading[],
  ruoloCosts: Map<number, number>,
  noticeCosts: Map<number, number>,
  distrettiById: Map<string, CatDistretto>,
): YearSummary[] {
  const buckets = new Map<number, CatMeterReading[]>();
  for (const item of readings) {
    if (item.record_kind !== "meter_reading") continue;
    const year = Number(item.anno);
    if (!Number.isFinite(year)) continue;
    const bucket = buckets.get(year) ?? [];
    bucket.push(item);
    buckets.set(year, bucket);
  }

  return Array.from(buckets.entries())
    .map(([year, items]) => {
      const sortedItems = [...items].sort((left, right) => {
        const leftDate = readingTimestamp(left);
        const rightDate = readingTimestamp(right);
        if (leftDate !== rightDate) return rightDate - leftDate;
        return left.punto_consegna.localeCompare(right.punto_consegna, "it");
      });
      const uniquePoints = new Set(sortedItems.map((item) => `${item.punto_consegna}::${item.matricola ?? ""}`)).size;
      const warningCount = sortedItems.filter((item) => item.validation_status === "warning").length;
      const validatedCount = sortedItems.filter(isManuallyValidated).length;
      const latestDate = sortedItems.find((item) => item.data_lettura)?.data_lettura ?? null;
      let totalConsumption = 0;
      let tariffCost = 0;
      let tariffCoverage = 0;
      for (const reading of sortedItems) {
        const consumption = readingConsumption(reading) ?? 0;
        totalConsumption += consumption;
        if (consumption <= 0) continue;
        const distretto = distrettiById.get(reading.distretto_id);
        const rule = DISTRETTO_TARIFF_RULES.find((candidate) => candidate.match(distretto));
        if (!rule) continue;
        tariffCost += consumption * rule.euroPerMc * rule.multiplier;
        tariffCoverage += 1;
      }
      const costCandidates: { source: YearSummary["costSource"]; cost: number | null | undefined }[] = [
        { source: "tariff_rules", cost: tariffCoverage > 0 ? tariffCost : null },
        { source: "ruolo_0985", cost: ruoloCosts.get(year) },
        { source: "payment_notices", cost: noticeCosts.get(year) },
      ];
      const selectedCost: SelectedCost = costCandidates.find(
        (candidate): candidate is SelectedCost => candidate.cost != null,
      ) ?? { source: null, cost: null };

      return {
        year,
        items: sortedItems,
        totalConsumption,
        uniquePoints,
        warningCount,
        validatedCount,
        latestDate,
        associatedCost: selectedCost.cost,
        costSource: selectedCost.source,
        tariffCoverage,
      };
    })
    .sort((left, right) => right.year - left.year);
}

function useSubjectMeterReadingsData(subjectId: string, token: string) {
  const [readings, setReadings] = useState<CatMeterReading[]>([]);
  const [distretti, setDistretti] = useState<CatDistretto[]>([]);
  const [paymentNotices, setPaymentNotices] = useState<AnagraficaPaymentNotice[]>([]);
  const [ruoloAvvisi, setRuoloAvvisi] = useState<RuoloAvvisoListItemResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [ruoloAccessMissing, setRuoloAccessMissing] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError(null);
      setRuoloAccessMissing(false);

      try {
        const [readingsResult, noticesResult, ruoloResult, distrettiResult] = await Promise.allSettled([
          catastoGetMeterReadingsBySubject(token, subjectId),
          getUtenzeSubjectPaymentNotices(token, subjectId),
          getAvvisiBySubject(token, subjectId),
          catastoListDistretti(token),
        ]);

        if (cancelled) return;

        if (readingsResult.status === "fulfilled") {
          setReadings(readingsResult.value);
        } else {
          throw readingsResult.reason;
        }

        setPaymentNotices(settledValueOr(noticesResult, []));

        if (ruoloResult.status === "fulfilled") {
          setRuoloAvvisi(ruoloResult.value);
        } else {
          const message = ruoloResult.reason instanceof Error ? ruoloResult.reason.message : String(ruoloResult.reason);
          if (message.includes("403") || message.includes("Module access")) {
            setRuoloAccessMissing(true);
            setRuoloAvvisi([]);
          } else {
            throw ruoloResult.reason;
          }
        }

        setDistretti(settledValueOr(distrettiResult, []));
      } catch (loadError) {
        setError(errorMessageOr(loadError, "Errore caricamento letture contatori soggetto"));
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [subjectId, token]);

  const distrettiById = useMemo(() => new Map(distretti.map((item) => [item.id, item])), [distretti]);

  const yearSummaries = useMemo(
    () => buildYearSummaries(readings, buildRoleCostByYear(ruoloAvvisi), buildNoticeCostByYear(paymentNotices), distrettiById),
    [readings, ruoloAvvisi, paymentNotices, distrettiById],
  );

  return {
    loading,
    error,
    ruoloAccessMissing,
    yearSummaries,
  };
}

function MeterReadingsMessage({ message }: { message: string }) {
  return (
    <section className="rounded-[28px] border border-[#d9dfd6] bg-white p-5 shadow-panel">
      <p className="text-sm text-gray-500">{message}</p>
    </section>
  );
}

export function UtenzeMeterReadingsSection({ subjectId, token }: Props) {
  const data = useSubjectMeterReadingsData(subjectId, token);

  if (data.loading) {
    return <MeterReadingsMessage message="Caricamento letture contatori del soggetto..." />;
  }

  if (data.error) {
    return (
      <section className="rounded-[28px] border border-red-200 bg-red-50 p-5 text-sm text-red-700 shadow-panel">
        {data.error}
      </section>
    );
  }

  if (data.yearSummaries.length === 0) {
    return <MeterReadingsMessage message="Nessuna lettura contatore collegata a questo soggetto." />;
  }

  const latestYear = data.yearSummaries[0];
  const totalYears = data.yearSummaries.length;
  const totalReadings = data.yearSummaries.reduce((sum, item) => sum + item.items.length, 0);
  const totalWarnings = data.yearSummaries.reduce((sum, item) => sum + item.warningCount, 0);

  return (
    <section className="space-y-4">
      <UtenzeMeterReadingsHero
        latestYear={latestYear}
        totalYears={totalYears}
        totalReadings={totalReadings}
        totalWarnings={totalWarnings}
      />

      {data.ruoloAccessMissing ? (
        <div className="rounded-2xl border border-amber-100 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Il modulo Ruolo non e accessibile con l&apos;utente corrente: il costo associato usa il fallback dagli avvisi di pagamento quando presente.
        </div>
      ) : null}

      <div className="space-y-3">
        {data.yearSummaries.map((summary) => (
          <UtenzeMeterReadingYearCard key={summary.year} summary={summary} isLatest={summary.year === latestYear.year} />
        ))}
      </div>

      <div className="flex justify-end">
        <Link className="btn-secondary" href="/catasto/letture-contatori">
          Apri registro completo Catasto
        </Link>
      </div>
    </section>
  );
}
