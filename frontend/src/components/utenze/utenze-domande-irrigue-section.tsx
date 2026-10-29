"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import {
  ModuleWorkspaceHero,
  ModuleWorkspaceMiniStat,
  ModuleWorkspaceNoticeCard,
} from "@/components/layout/module-workspace-hero";
import { DocumentIcon, GridIcon } from "@/components/ui/icons";
import {
  DomandaIrriguaCard,
  domandaActivityDate,
  formatDomandaArea,
  parseDomandaDecimal,
} from "@/components/utenze/utenze-domanda-irrigua-card";
import { listSubjectDomandeIrrigue } from "@/lib/catasto-domande-irrigue-subject-api";
import { formatDateTime } from "@/lib/presentation";
import type { CatDomandaIrrigua, CatDomandeIrrigueListResponse } from "@/types/catasto";

export {
  contextLabel,
  detailKey,
  domandaStatusClassName,
  formatDomandaArea,
  formatDomandaMoney,
  parseDomandaDecimal,
} from "@/components/utenze/utenze-domanda-irrigua-card";

type Props = {
  subjectId: string;
  token: string;
  utenzaId?: string | null;
};

type SubjectDomandeIrrigueSummary = {
  domandeCount: number;
  particelleCount: number;
  totalSupIrrMq: number | null;
  totalSupRichiestaMq: number | null;
  totalBonusMq: number | null;
  totalMalusMq: number | null;
  availableYears: number[];
  latestActivityAt: string | null;
};

const SUBJECT_DOMANDE_LIMIT = 120;

const UTENZA_COPY = {
  loading: "Caricamento domande irrigue dell'utenza...",
  empty: "Nessuna domanda irrigua importata risulta collegata a questa utenza.",
  title: "Domande irrigue Capacitas dell'utenza",
  description: "Domande collegate alla specifica utenza consortile tramite matching Capacitas. Le righe particella riportano colture, superfici e contesto CCO/COM/PVC/FRA/CCS importato.",
};

const SUBJECT_COPY: typeof UTENZA_COPY = {
  loading: "Caricamento domande irrigue del soggetto...",
  empty: "Nessuna domanda irrigua importata risulta collegata a questo soggetto.",
  title: "Domande irrigue Capacitas",
  description: "Domande collegate al soggetto GAIA tramite matching Capacitas. Le righe particella riportano colture, superfici e contesto CCO/COM/PVC/FRA/CCS importato.",
};

type DomandaAreaTotalField = "tot_sup_irr_mq" | "tot_sup_richiesta_mq" | "tot_sup_bonus_mq" | "tot_sup_malus_mq";

function sumDomandaArea(items: CatDomandaIrrigua[], field: DomandaAreaTotalField): number | null {
  let total = 0;
  let hasValue = false;
  for (const domanda of items) {
    const value = parseDomandaDecimal(domanda[field]);
    if (value != null) {
      hasValue = true;
      total += value;
    }
  }
  return hasValue ? total : null;
}

export function summarizeSubjectDomandeIrrigue(items: CatDomandaIrrigua[]): SubjectDomandeIrrigueSummary {
  let particelleCount = 0;
  let latestTimestamp = 0;
  const years = new Set<number>();

  for (const domanda of items) {
    particelleCount += domanda.particelle.length;
    years.add(domanda.anno);

    const activityDate = domandaActivityDate(domanda);
    if (activityDate) {
      const timestamp = new Date(activityDate).getTime();
      if (Number.isFinite(timestamp) && timestamp > latestTimestamp) {
        latestTimestamp = timestamp;
      }
    }
  }

  return {
    domandeCount: items.length,
    particelleCount,
    totalSupIrrMq: sumDomandaArea(items, "tot_sup_irr_mq"),
    totalSupRichiestaMq: sumDomandaArea(items, "tot_sup_richiesta_mq"),
    totalBonusMq: sumDomandaArea(items, "tot_sup_bonus_mq"),
    totalMalusMq: sumDomandaArea(items, "tot_sup_malus_mq"),
    availableYears: Array.from(years).sort((left, right) => right - left),
    latestActivityAt: latestTimestamp > 0 ? new Date(latestTimestamp).toISOString() : null,
  };
}

function isModuleAccessError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes("403") || message.includes("Module access");
}

function normalizeLoadError(error: unknown): string {
  return error instanceof Error ? error.message : "Errore caricamento domande irrigue";
}

export function yearsLabel(years: number[]): string {
  return years.length === 0 ? "N/D" : years.join(", ");
}

function DomandeIrrigueMessageCard({ message }: { message: string }) {
  return (
    <section className="rounded-[28px] border border-[#d9dfd6] bg-white p-5 shadow-panel">
      <p className="text-sm text-gray-500">{message}</p>
    </section>
  );
}

function DomandeIrrigueSummaryHero({ summary, copy }: { summary: SubjectDomandeIrrigueSummary; copy: typeof UTENZA_COPY }) {
  return (
    <ModuleWorkspaceHero
      compact
      badge={
        <>
          <DocumentIcon className="h-3.5 w-3.5" />
          Domande irrigue
        </>
      }
      title={copy.title}
      description={copy.description}
      actions={
        <>
          <ModuleWorkspaceNoticeCard compact title="Superficie irrigata" description={formatDomandaArea(summary.totalSupIrrMq)} tone="success" />
          <ModuleWorkspaceNoticeCard compact title="Ultima attivita" description={summary.latestActivityAt ? formatDateTime(summary.latestActivityAt) : "-"} tone="warning" />
        </>
      }
    >
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <ModuleWorkspaceMiniStat compact eyebrow="Domande" value={summary.domandeCount} description={`Annualita: ${yearsLabel(summary.availableYears)}`} />
        <ModuleWorkspaceMiniStat compact eyebrow="Particelle dichiarate" value={summary.particelleCount} description="Righe dettaglio importate da domandeIrrigaz.aspx" tone="success" />
        <ModuleWorkspaceMiniStat compact eyebrow="Superficie richiesta" value={formatDomandaArea(summary.totalSupRichiestaMq)} description="Totale richiesto sulle testate domanda" tone="success" />
        <ModuleWorkspaceMiniStat compact eyebrow="Bonus / Malus" value={`${formatDomandaArea(summary.totalBonusMq)} / ${formatDomandaArea(summary.totalMalusMq)}`} description="Superfici rettifica salvate da Capacitas" tone="warning" />
      </div>
    </ModuleWorkspaceHero>
  );
}

export function UtenzeDomandeIrrigueSection({ subjectId, token, utenzaId = null }: Props) {
  const [payload, setPayload] = useState<CatDomandeIrrigueListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [catastoAccessMissing, setCatastoAccessMissing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setCatastoAccessMissing(false);
    setPayload(null);

    listSubjectDomandeIrrigue(token, subjectId, { utenzaId, limit: SUBJECT_DOMANDE_LIMIT, offset: 0 })
      .then((response) => {
        /* v8 ignore next -- evita setState dopo un cambio rapido di soggetto o unmount. */
        if (cancelled) return;
        setPayload(response);
      })
      .catch((loadError: unknown) => {
        /* v8 ignore next -- evita setState dopo un cambio rapido di soggetto o unmount. */
        if (cancelled) return;
        if (isModuleAccessError(loadError)) {
          setCatastoAccessMissing(true);
          return;
        }
        setError(normalizeLoadError(loadError));
      })
      .finally(() => {
        /* v8 ignore next -- evita setState dopo un cambio rapido di soggetto o unmount. */
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [subjectId, token, utenzaId]);

  const copy = utenzaId ? UTENZA_COPY : SUBJECT_COPY;

  if (loading) {
    return <DomandeIrrigueMessageCard message={copy.loading} />;
  }

  if (catastoAccessMissing) {
    return (
      <section className="rounded-[28px] border border-amber-200 bg-amber-50 p-5 text-sm text-amber-800 shadow-panel">
        Il modulo Catasto non e accessibile con l&apos;utente corrente: le domande irrigue non sono disponibili.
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

  if (payload == null || payload.items.length === 0) {
    return <DomandeIrrigueMessageCard message={copy.empty} />;
  }

  const items = payload.items;
  const summary = summarizeSubjectDomandeIrrigue(items);
  const shownLimitWarning = payload.total > items.length;

  return (
    <section className="space-y-4">
      <DomandeIrrigueSummaryHero summary={summary} copy={copy} />

      {shownLimitWarning ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Visualizzate {items.length} domande su {payload.total}. Apri il registro Catasto per una consultazione paginata completa.
        </div>
      ) : null}

      <div className="space-y-3">
        {items.map((domanda) => (
          <DomandaIrriguaCard key={domanda.id} domanda={domanda} />
        ))}
      </div>

      <div className="flex justify-end">
        <Link className="inline-flex items-center gap-2 rounded-xl border border-[#d9e8df] bg-white px-4 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50" href="/catasto/domande-irrigue">
          <GridIcon className="h-4 w-4" />
          Apri registro domande
        </Link>
      </div>
    </section>
  );
}
