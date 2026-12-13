"use client";

import Link from "next/link";
import type { useRouter } from "next/navigation";
import { useMemo } from "react";

import { AlertBanner } from "@/components/ui/alert-banner";
import { DataTable } from "@/components/table/data-table";
import type { ColumnDef } from "@tanstack/react-table";
import { AnomaliaStatusBadge } from "@/components/catasto/AnomaliaStatusBadge";
import { AnomaliaStatusPill } from "@/components/catasto/AnomaliaStatusPill";
import type { CatAnomalia, CatDistretto, CatParticella } from "@/types/catasto";
import { formatHaFromMq } from "./distretto-detail-export";
import { currentYear, type DistrettoDetailState, type TabKey } from "./use-distretto-detail";

export function useDistrettoDetailColumns() {
  const particelleColumns = useMemo<ColumnDef<CatParticella>[]>(
    () => [
      {
        header: "Comune",
        accessorKey: "nome_comune",
        cell: ({ row }) => (
          <div>
            <p className="text-sm font-medium text-gray-900">{row.original.nome_comune ?? row.original.cod_comune_capacitas}</p>
            <p className="text-xs text-gray-400">Codice Capacitas {row.original.cod_comune_capacitas}</p>
          </div>
        ),
      },
      {
        header: "Riferimento",
        id: "rif",
        cell: ({ row }) => (
          <span className="text-sm text-gray-700">
            Fg.{row.original.foglio} Part.{row.original.particella}
            {row.original.subalterno ? ` Sub.${row.original.subalterno}` : ""}
          </span>
        ),
      },
      {
        header: "Sup. catastale (ha)",
        id: "supCatastale",
        cell: ({ row }) => (
          <span className="text-sm text-gray-700">
            {row.original.superficie_mq ? `${formatHaFromMq(row.original.superficie_mq)} ha` : "—"}
          </span>
        ),
      },
      {
        header: "Sup. grafica (ha)",
        id: "supGrafica",
        cell: ({ row }) => (
          <span className="text-sm text-gray-700">
            {row.original.superficie_grafica_mq ? `${formatHaFromMq(row.original.superficie_grafica_mq)} ha` : "—"}
          </span>
        ),
      },
    ],
    [],
  );

  const anomalieColumns = useMemo<ColumnDef<CatAnomalia>[]>(
    () => [
      { header: "Sev", accessorKey: "severita", cell: ({ row }) => <AnomaliaStatusBadge severita={row.original.severita} /> },
      { header: "Tipo", accessorKey: "tipo", cell: ({ row }) => <span className="text-sm font-medium text-gray-900">{row.original.tipo}</span> },
      { header: "Stato", accessorKey: "status", cell: ({ row }) => <AnomaliaStatusPill status={row.original.status} /> },
      { header: "Descrizione", accessorKey: "descrizione", cell: ({ row }) => <span className="text-sm text-gray-600">{row.original.descrizione ?? "—"}</span> },
    ],
    [],
  );
  return {
    particelleColumns,
    anomalieColumns,
  };
}

export function DistrettoDetailAlerts({
  loadError,
  annoNotice,
  exportError,
}: {
  loadError: string | null;
  annoNotice: string | null;
  exportError: string | null;
}) {
  return (
    <>
      {loadError ? (
        <AlertBanner variant="danger" title="Errore caricamento">
          {loadError}
        </AlertBanner>
      ) : null}

      {annoNotice ? (
        <AlertBanner variant="warning" title="Anno campagna">
          {annoNotice}
        </AlertBanner>
      ) : null}

      {exportError ? (
        <AlertBanner variant="danger" title="Errore export">
          {exportError}
        </AlertBanner>
      ) : null}
    </>
  );
}

export function DistrettoDetailHeader({
  distretto,
  anno,
  setAnno,
}: {
  distretto: CatDistretto | null;
  anno: number;
  setAnno: DistrettoDetailState["setAnno"];
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <p className="text-lg font-semibold text-gray-900">{distretto?.nome_distretto ?? "—"}</p>
        <p className="mt-1 text-sm text-gray-500">
          N. distretto: <span className="font-medium text-gray-800">{distretto?.num_distretto ?? "—"}</span>
        </p>
      </div>
      <div>
        <p className="text-sm text-gray-500">Anno campagna</p>
        <select className="form-control mt-1 w-[160px]" value={String(anno)} onChange={(e) => setAnno(Number(e.target.value))}>
          {[currentYear() + 1, currentYear(), currentYear() - 1, currentYear() - 2].map((y) => (
            <option key={y} value={String(y)}>
              {y}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

export function DistrettoDetailTabs({
  tab,
  setTab,
}: {
  tab: TabKey;
  setTab: DistrettoDetailState["setTab"];
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        className={`rounded-xl px-3 py-2 text-sm font-medium transition ${tab === "particelle" ? "bg-[#EAF3E8] text-[#1D4E35]" : "bg-white text-gray-600 hover:bg-gray-50"}`}
        onClick={() => setTab("particelle")}
      >
        Particelle
      </button>
      <button
        type="button"
        className={`rounded-xl px-3 py-2 text-sm font-medium transition ${tab === "anomalie" ? "bg-[#EAF3E8] text-[#1D4E35]" : "bg-white text-gray-600 hover:bg-gray-50"}`}
        onClick={() => setTab("anomalie")}
      >
        Anomalie
      </button>
    </div>
  );
}

export function DistrettoDetailTabPanel({
  tab,
  particelle,
  anomalie,
  particelleColumns,
  anomalieColumns,
  isLoading,
  router,
  isEmbedded,
}: {
  tab: TabKey;
  particelle: CatParticella[];
  anomalie: CatAnomalia[];
  particelleColumns: ColumnDef<CatParticella>[];
  anomalieColumns: ColumnDef<CatAnomalia>[];
  isLoading: boolean;
  router: ReturnType<typeof useRouter>;
  isEmbedded: boolean;
}) {
  return tab === "particelle" ? (
    <article className="panel-card">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-gray-900">Particelle (prime 200)</p>
          <p className="mt-1 text-sm text-gray-500">Filtrate per numero distretto.</p>
        </div>
        <p className="text-sm text-gray-500">{isLoading ? "Caricamento…" : `${particelle.length} righe`}</p>
      </div>
      <div className="mt-4">
        <DataTable
          data={particelle}
          columns={particelleColumns}
          initialPageSize={12}
          onRowClick={(row) => {
            router.push(isEmbedded ? `/catasto/particelle/${row.id}?embedded=1` : `/catasto/particelle/${row.id}`);
          }}
          emptyTitle={isLoading ? "Caricamento…" : "Nessuna particella"}
          emptyDescription={isLoading ? "Sto caricando le particelle." : "Non risultano particelle per questo distretto."}
        />
      </div>
    </article>
  ) : (
    <article className="panel-card">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-gray-900">Anomalie aperte (prime 200)</p>
          <p className="mt-1 text-sm text-gray-500">Filtrate per distretto e anno campagna.</p>
        </div>
        <Link className="text-sm font-medium text-[#1D4E35] underline underline-offset-2" href="/catasto/anomalie">
          Vista completa
        </Link>
      </div>
      <div className="mt-4">
        <DataTable
          data={anomalie}
          columns={anomalieColumns}
          initialPageSize={12}
          emptyTitle={isLoading ? "Caricamento…" : "Nessuna anomalia"}
          emptyDescription={isLoading ? "Sto caricando le anomalie." : "Non risultano anomalie aperte per questo distretto/anno."}
        />
      </div>
    </article>
  );
}
