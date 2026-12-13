"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import { ImportFleetTransactionsModal } from "@/components/operazioni/import-fleet-transactions-modal";
import {
  OperazioniCollectionHero,
  OperazioniCollectionPanel,
  OperazioniHeroNotice,
  OperazioniMetricStrip,
  OperazioniToolbar,
} from "@/components/operazioni/collection-layout";
import { OperazioniModulePage } from "@/components/operazioni/operazioni-module-page";
import { MetricCard } from "@/components/ui/metric-card";
import { TruckIcon } from "@/components/ui/icons";
import { getVehicles } from "@/features/operazioni/api/client";

import { statusLabels, titleCaseStatus, VehicleCollection, type VehicleItem } from "./vehicle-collection";

interface FleetMetrics {
  available: number;
  inUse: number;
  maintenance: number;
  assigned: number;
}

const statusFilterOptions = [
  { value: "", label: "Tutti gli stati" },
  ...Object.entries(statusLabels).map(([value, label]) => ({ value, label })),
];

function normalizeSearch(value: string): string {
  return value.trim();
}

function countVehiclesWithStatus(vehicles: VehicleItem[], status: string): number {
  return vehicles.filter((vehicle) => vehicle.current_status === status).length;
}

function MezziHero({
  loadError,
  metrics,
  statusFilter,
  search,
  onImportClick,
}: {
  loadError: string | null;
  metrics: FleetMetrics;
  statusFilter: string;
  search: string;
  onImportClick: () => void;
}) {
  return (
    <OperazioniCollectionHero
      eyebrow="Fleet registry"
      icon={<TruckIcon className="h-3.5 w-3.5" />}
      title="Mezzi operativi con stato di disponibilità, assegnazione e manutenzione sempre in evidenza."
      description="Vista allineata al workspace Operazioni: filtri rapidi e lista leggibile per codice/targa, tipologia e stato corrente."
    >
      {loadError ? (
        <OperazioniHeroNotice title="Caricamento non riuscito" description={loadError} tone="danger" />
      ) : (
        <OperazioniHeroNotice
          title="Sintesi flotta"
          description={`${metrics.available} disponibili, ${metrics.assigned} assegnati, ${metrics.inUse} in uso, ${metrics.maintenance} in manutenzione.`}
        />
      )}
      <div className="rounded-2xl border border-white/80 bg-white/75 px-4 py-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-gray-500">Filtro attivo</p>
        <p className="mt-2 text-sm font-medium text-gray-900">{statusFilter ? titleCaseStatus(statusFilter) : "Tutti gli stati"}</p>
        <p className="mt-1 text-sm text-gray-600">
          {normalizeSearch(search) ? `Ricerca: ${normalizeSearch(search)}` : "Nessuna ricerca testuale applicata."}
        </p>
      </div>
      <div className="flex flex-wrap gap-3">
        <Link href="/operazioni/mezzi/rifornimenti-white" className="btn-secondary">
          Eventi White rifornimenti
        </Link>
        <Link href="/operazioni/mezzi/transazioni-non-risolte" className="btn-secondary">
          Transazioni non risolte
        </Link>
        <button className="btn-primary" type="button" onClick={onImportClick}>
          Importa transazioni flotte
        </button>
      </div>
    </OperazioniCollectionHero>
  );
}

function MezziContent() {
  const [vehicles, setVehicles] = useState<VehicleItem[]>([]);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const params: Record<string, string> = { page_size: "24" };
      if (search.trim()) params.search = search.trim();
      if (statusFilter) params.status = statusFilter;
      const data = await getVehicles(params);
      setVehicles(data.items ?? []);
      setTotal(data.total ?? 0);
      setLoadError(null);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Errore nel caricamento mezzi");
    } finally {
      setIsLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const metrics = useMemo(
    () => ({
      available: countVehiclesWithStatus(vehicles, "available"),
      inUse: countVehiclesWithStatus(vehicles, "in_use"),
      maintenance: countVehiclesWithStatus(vehicles, "maintenance"),
      assigned: countVehiclesWithStatus(vehicles, "assigned"),
    }),
    [vehicles],
  );

  return (
    <div className="page-stack">
      <MezziHero
        loadError={loadError}
        metrics={metrics}
        statusFilter={statusFilter}
        search={search}
        onImportClick={() => setIsImportModalOpen(true)}
      />

      <OperazioniMetricStrip>
        <MetricCard label="Mezzi totali" value={total} sub="Veicoli registrati" />
        <MetricCard label="Disponibili" value={metrics.available} sub="Pronti all'uso" variant="success" />
        <MetricCard label="Assegnati" value={metrics.assigned} sub="In carico a operatori" variant="info" />
        <MetricCard label="In manutenzione" value={metrics.maintenance} sub="Fuori servizio" variant="danger" />
      </OperazioniMetricStrip>

      <OperazioniCollectionPanel
        title="Parco mezzi"
        description="Ricerca per codice, targa o nome e filtro per stato operativo. L'elenco mostra prima i mezzi piu usati."
        count={vehicles.length}
      >
        <OperazioniToolbar
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Cerca per nome, codice o targa"
          filterValue={statusFilter}
          onFilterChange={setStatusFilter}
          filterOptions={statusFilterOptions}
        />

        <VehicleCollection isLoading={isLoading} vehicles={vehicles} />
      </OperazioniCollectionPanel>

      <ImportFleetTransactionsModal
        open={isImportModalOpen}
        onClose={() => {
          setIsImportModalOpen(false);
        }}
      />
    </div>
  );
}

export default function MezziPage() {
  return (
    <OperazioniModulePage
      title="Mezzi"
      description="Anagrafica mezzi, assegnazioni, sessioni d’uso, carburante e manutenzioni."
      breadcrumb="Lista"
    >
      {() => <MezziContent />}
    </OperazioniModulePage>
  );
}
