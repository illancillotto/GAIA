"use client";

import { useMemo } from "react";
import type { ColumnDef } from "@tanstack/react-table";

import {
  DistrettoPriorityPill,
  formatEuro,
  formatHaFromMq,
  ratio,
} from "@/components/catasto/distretti/distretti-overview-sections";
import type { CatDistretto, CatDistrettoKpi } from "@/types/catasto";

export type DistrettoRow = CatDistretto & {
  kpi: CatDistrettoKpi | null;
  superficieHa: number;
  importoTotale: number;
  priorityScore: number;
};

function distrettoChartLabels(row: DistrettoRow) {
  return {
    name: `D${row.num_distretto} · ${row.nome_distretto ?? "Senza nome"}`,
    fullName: `Distretto ${row.num_distretto}${row.nome_distretto ? ` · ${row.nome_distretto}` : ""}`,
  };
}

export function useDistrettiAggregates(rows: DistrettoRow[]) {
  const totals = useMemo(() => {
    const activeRows = rows.filter((row) => row.attivo);
    const withKpi = rows.filter((row) => row.kpi != null);
    const anomaliesTotal = withKpi.reduce((acc, row) => acc + (row.kpi?.totale_anomalie ?? 0), 0);
    const errorsTotal = withKpi.reduce((acc, row) => acc + (row.kpi?.anomalie_error ?? 0), 0);
    return {
      distretti: rows.length,
      attivi: activeRows.length,
      supHa: withKpi.reduce((acc, row) => acc + row.superficieHa, 0),
      importo0648: withKpi.reduce((acc, row) => acc + Number(row.kpi?.importo_totale_0648 || 0), 0),
      importo0985: withKpi.reduce((acc, row) => acc + Number(row.kpi?.importo_totale_0985 || 0), 0),
      totaleUtenze: withKpi.reduce((acc, row) => acc + (row.kpi?.totale_utenze ?? 0), 0),
      totaleParticelle: withKpi.reduce((acc, row) => acc + (row.kpi?.totale_particelle ?? 0), 0),
      anomalie: anomaliesTotal,
      anomalieError: errorsTotal,
      quotaError: ratio(errorsTotal, anomaliesTotal),
    };
  }, [rows]);

  const rankedRows = useMemo(() => [...rows].sort((a, b) => b.priorityScore - a.priorityScore), [rows]);

  const topOperationalData = useMemo(
    () =>
      rankedRows
        .filter((row) => row.kpi != null)
        .slice(0, 6)
        .map((row) => ({
          ...distrettoChartLabels(row),
          anomalie: row.kpi?.totale_anomalie ?? 0,
          errori: row.kpi?.anomalie_error ?? 0,
          utenze: row.kpi?.totale_utenze ?? 0,
        })),
    [rankedRows],
  );

  const economicData = useMemo(
    () =>
      [...rows]
        .filter((row) => row.kpi != null)
        .sort((a, b) => b.importoTotale - a.importoTotale)
        .slice(0, 5)
        .map((row) => ({
          ...distrettoChartLabels(row),
          importo0648: Number(row.kpi?.importo_totale_0648 || 0),
          importo0985: Number(row.kpi?.importo_totale_0985 || 0),
        })),
    [rows],
  );

  return {
    totals,
    rankedRows,
    topOperationalData,
    economicData,
  };
}

export type DistrettiAggregates = ReturnType<typeof useDistrettiAggregates>;

export function useDistrettiStatus(rows: DistrettoRow[], rankedRows: DistrettoRow[]) {
  const statusBreakdown = useMemo(() => {
    const withKpi = rows.filter((row) => row.kpi != null).length;
    const stabili = rows.filter((row) => row.kpi != null && (row.kpi?.totale_anomalie ?? 0) === 0).length;
    const conAnomalie = rows.filter((row) => row.kpi != null && (row.kpi?.totale_anomalie ?? 0) > 0).length;
    const senzaKpi = rows.filter((row) => row.kpi == null).length;
    return { withKpi, stabili, conAnomalie, senzaKpi };
  }, [rows]);

  const spotlightRows = useMemo(
    () => rankedRows.filter((row) => row.kpi != null).slice(0, 3),
    [rankedRows],
  );

  return {
    statusBreakdown,
    spotlightRows,
  };
}

export type DistrettiStatus = ReturnType<typeof useDistrettiStatus>;

export function useDistrettiColumns() {
  const columns = useMemo<ColumnDef<DistrettoRow>[]>(
    () => [
      {
        header: "Distretto",
        id: "distretto",
        accessorFn: (row) => row.num_distretto,
        cell: ({ row }) => (
          <div>
            <p className="text-sm font-semibold text-slate-950">Distretto {row.original.num_distretto}</p>
            <p className="mt-0.5 text-xs text-slate-500">{row.original.nome_distretto ?? "Nome non disponibile"}</p>
          </div>
        ),
      },
      {
        header: "Priorità",
        id: "priority",
        accessorFn: (row) => row.priorityScore,
        cell: ({ row }) => <DistrettoPriorityPill anomalie={row.original.kpi?.totale_anomalie ?? 0} />,
      },
      {
        header: "Copertura",
        id: "coverage",
        accessorFn: (row) => row.superficieHa,
        cell: ({ row }) => (
          <div className="min-w-[120px]">
            <p className="text-sm font-medium text-slate-800">{row.original.kpi ? `${formatHaFromMq(row.original.kpi.superficie_irrigabile_mq)} ha` : "—"}</p>
            <p className="text-xs text-slate-500">{row.original.kpi ? `${row.original.kpi.totale_particelle} particelle` : "Nessun indicatore"}</p>
          </div>
        ),
      },
      {
        header: "Utenze",
        id: "utenze",
        accessorFn: (row) => row.kpi?.totale_utenze ?? -1,
        cell: ({ row }) => <span className="text-sm text-slate-700">{row.original.kpi ? row.original.kpi.totale_utenze : "—"}</span>,
      },
      {
        header: "Anomalie",
        id: "anomalie",
        accessorFn: (row) => row.kpi?.totale_anomalie ?? -1,
        cell: ({ row }) => {
          const total = row.original.kpi?.totale_anomalie ?? 0;
          const errors = row.original.kpi?.anomalie_error ?? 0;
          return row.original.kpi ? (
            <div className="min-w-[120px]">
              <p className="text-sm font-medium text-slate-800">{total}</p>
              <p className="text-xs text-slate-500">{errors} errori</p>
            </div>
          ) : (
            <span className="text-sm text-slate-400">—</span>
          );
        },
      },
      {
        header: "Valore",
        id: "valore",
        accessorFn: (row) => row.importoTotale,
        cell: ({ row }) => (
          <div className="min-w-[140px]">
            <p className="text-sm font-medium text-slate-900">{row.original.kpi ? formatEuro(row.original.importoTotale) : "—"}</p>
            <p className="text-xs text-slate-500">
              {row.original.kpi ? `0648 ${formatEuro(row.original.kpi.importo_totale_0648)}` : "Nessun importo"}
            </p>
          </div>
        ),
      },
    ],
    [],
  );

  return columns;
}
