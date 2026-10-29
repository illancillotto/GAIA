"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import {
  ModuleWorkspaceHero,
  ModuleWorkspaceMiniStat,
  ModuleWorkspaceNoticeCard,
} from "@/components/layout/module-workspace-hero";
import { DocumentIcon } from "@/components/ui/icons";
import { getAvvisiBySubject } from "@/lib/ruolo-api";
import { catastoGetMeterReadingsBySubject, catastoListDistretti } from "@/lib/api/catasto";
import { getUtenzeSubjectPaymentNotices } from "@/lib/api";
import { errorMessageOr } from "@/lib/presentation";
import type { CatDistretto, CatMeterReading } from "@/types/catasto";
import type { AnagraficaPaymentNotice } from "@/types/api";
import type { RuoloAvvisoListItemResponse } from "@/types/ruolo";
import { parseNumeric } from "./number-format";
import { UtenzeMeterReadingYearCard } from "./utenze-meter-reading-year-card";
import {
  costSourceText,
  formatConsumption,
  formatEuro,
  isManuallyValidated,
  readingConsumption,
  warningTone,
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

export function UtenzeMeterReadingsSection({ subjectId, token }: Props) {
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

  if (loading) {
    return (
      <section className="rounded-[28px] border border-[#d9dfd6] bg-white p-5 shadow-panel">
        <p className="text-sm text-gray-500">Caricamento letture contatori del soggetto...</p>
      </section>
    );
  }

  if (error) {
    return (
      <section className="rounded-[28px] border border-red-200 bg-red-50 p-5 text-sm text-red-700 shadow-panel">
        {error}
      </section>
    );
  }

  if (yearSummaries.length === 0) {
    return (
      <section className="rounded-[28px] border border-[#d9dfd6] bg-white p-5 shadow-panel">
        <p className="text-sm text-gray-500">Nessuna lettura contatore collegata a questo soggetto.</p>
      </section>
    );
  }

  const latestYear = yearSummaries[0];
  const totalYears = yearSummaries.length;
  const totalReadings = yearSummaries.reduce((sum, item) => sum + item.items.length, 0);
  const totalWarnings = yearSummaries.reduce((sum, item) => sum + item.warningCount, 0);

  return (
    <section className="space-y-4">
      <ModuleWorkspaceHero
        compact
        badge={
          <>
            <DocumentIcon className="h-3.5 w-3.5" />
            Letture
          </>
        }
        title={`Ultimo anno disponibile: ${latestYear.year}`}
        description="Cruscotto storico annuale delle letture contatori collegate al soggetto, con consumo aggregato e costo economico associato quando disponibile."
        actions={
          <>
            <ModuleWorkspaceNoticeCard
              compact
              title={`Consumo ${latestYear.year}`}
              description={formatConsumption(latestYear.totalConsumption)}
              tone="success"
            />
            <ModuleWorkspaceNoticeCard
              compact
              title={`Costo associato ${latestYear.year}`}
              description={formatEuro(latestYear.associatedCost)}
              tone="warning"
            />
          </>
        }
      >
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <ModuleWorkspaceMiniStat
            compact
            eyebrow="Ultimo anno"
            value={formatConsumption(latestYear.totalConsumption)}
            description={`${latestYear.uniquePoints} punti/contatori su ${latestYear.items.length} letture`}
            tone="success"
          />
          <ModuleWorkspaceMiniStat
            compact
            eyebrow="Costo ultimo anno"
            value={formatEuro(latestYear.associatedCost)}
            description={costSourceText(latestYear).heroDescription}
            tone="warning"
          />
          <ModuleWorkspaceMiniStat
            compact
            eyebrow="Anni storici"
            value={totalYears}
            description={`${totalReadings} letture collegate nello storico`}
          />
          <ModuleWorkspaceMiniStat
            compact
            eyebrow="Warning aperti"
            value={totalWarnings}
            description="Somma delle letture ancora in warning nello storico disponibile"
            tone={warningTone(totalWarnings)}
          />
        </div>
      </ModuleWorkspaceHero>

      {ruoloAccessMissing ? (
        <div className="rounded-2xl border border-amber-100 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Il modulo Ruolo non e accessibile con l&apos;utente corrente: il costo associato usa il fallback dagli avvisi di pagamento quando presente.
        </div>
      ) : null}

      <div className="space-y-3">
        {yearSummaries.map((summary) => (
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
