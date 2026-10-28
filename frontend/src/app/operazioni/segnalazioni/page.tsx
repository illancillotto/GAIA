"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import {
  OperazioniCollectionHero,
  OperazioniCollectionPanel,
  OperazioniHeroNotice,
  OperazioniMetricStrip,
} from "@/components/operazioni/collection-layout";
import { OperazioniModulePage } from "@/components/operazioni/operazioni-module-page";
import { MetricCard } from "@/components/ui/metric-card";
import { AlertTriangleIcon } from "@/components/ui/icons";
import { getReports } from "@/features/operazioni/api/client";
import { errorMessageOr } from "@/lib/presentation";

import { SegnalazioniReportRegister } from "./report-register";

function SegnalazioniContent() {
  const [reports, setReports] = useState<Record<string, unknown>[]>([]);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const data = await getReports({ page_size: "50" });
      setReports(data.items ?? []);
      setTotal(data.total ?? 0);
      setLoadError(null);
    } catch (error) {
      setLoadError(errorMessageOr(error, "Errore nel caricamento segnalazioni"));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const linkedCount = reports.filter((r) => r.internal_case_id).length;
  const unlinkedCount = reports.filter((r) => !r.internal_case_id).length;

  return (
    <div className="page-stack">
      <OperazioniCollectionHero
        eyebrow="Field reports"
        icon={<AlertTriangleIcon className="h-3.5 w-3.5" />}
        title="Gestione segnalazioni dal campo con priorità visiva sul collegamento alle pratiche."
        description="Questa vista evidenzia il volume delle segnalazioni, il legame con le pratiche interne e la necessità di presidio sulle voci ancora scollegate."
      >
        {loadError ? (
          <OperazioniHeroNotice title="Caricamento non riuscito" description={loadError} tone="danger" />
        ) : (
          <OperazioniHeroNotice
            title="Situazione attuale"
            description={`${linkedCount} segnalazioni già collegate a pratica, ${unlinkedCount} ancora da agganciare.`}
          />
        )}
        <div className="rounded-2xl border border-white/80 bg-white/75 px-4 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-gray-500">Lettura consigliata</p>
          <p className="mt-2 text-sm font-medium text-gray-900">Parti dalle segnalazioni senza pratica</p>
          <p className="mt-1 text-sm text-gray-600">Sono quelle che richiedono la prossima azione amministrativa o tecnica.</p>
          <div className="mt-4">
            <Link href="/operazioni/segnalazioni/cruscotto" className="btn-primary">
              Apri cruscotto
            </Link>
          </div>
        </div>
      </OperazioniCollectionHero>

      <OperazioniMetricStrip>
        <MetricCard label="Segnalazioni totali" value={total} sub="Tutte le segnalazioni registrate" />
        <MetricCard label="Con pratica" value={linkedCount} sub="Segnalazioni con pratica collegata" variant="success" />
        <MetricCard label="Senza pratica" value={unlinkedCount} sub="Da collegare a pratica" variant="warning" />
      </OperazioniMetricStrip>

      <OperazioniCollectionPanel
        title="Registro segnalazioni"
        description="Elenco operativo con numero segnalazione, data e stato di presa in carico amministrativa."
        count={reports.length}
      >
        <SegnalazioniReportRegister isLoading={isLoading} reports={reports} />
      </OperazioniCollectionPanel>
    </div>
  );
}

export default function SegnalazioniPage() {
  return (
    <OperazioniModulePage
      title="Segnalazioni"
      description="Segnalazioni dal campo e collegamento alle pratiche interne."
      breadcrumb="Lista"
    >
      {() => <SegnalazioniContent />}
    </OperazioniModulePage>
  );
}
