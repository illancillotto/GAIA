"use client";

import { useEffect, useState } from "react";

import {
  OperazioniCollectionHero,
  OperazioniHeroNotice,
  OperazioniMetricStrip,
} from "@/components/operazioni/collection-layout";
import { OperazioniModulePage } from "@/components/operazioni/operazioni-module-page";
import { MetricCard } from "@/components/ui/metric-card";
import { TruckIcon } from "@/components/ui/icons";

import { MiniAppQuickAccessPanel, MiniAppQuickOperationsPanel } from "./miniapp-quick-links";

function MiniAppContent() {
  const [isOnline, setIsOnline] = useState(true);

  useEffect(() => {
    const syncStatus = () => setIsOnline(window.navigator.onLine);
    syncStatus();
    window.addEventListener("online", syncStatus);
    window.addEventListener("offline", syncStatus);
    return () => {
      window.removeEventListener("online", syncStatus);
      window.removeEventListener("offline", syncStatus);
    };
  }, []);

  return (
    <div className="page-stack">
      <OperazioniCollectionHero
        eyebrow="Mobile operations"
        icon={<TruckIcon className="h-3.5 w-3.5" />}
        title="Mini-app per operatori sul campo con azioni rapide, bozzature locali e continuità offline."
        description="Questa superficie concentra i task principali dell'operatore e mantiene immediato l'accesso alle bozze locali quando la connettività non è stabile."
      >
        <OperazioniHeroNotice
          title={isOnline ? "Connessione disponibile" : "Modalita offline"}
          description={
            isOnline
              ? "Le nuove operazioni possono essere inviate subito al backend."
              : "Le nuove operazioni devono essere salvate in locale e sincronizzate piu tardi."
          }
          tone={isOnline ? "default" : "danger"}
        />
      </OperazioniCollectionHero>

      <OperazioniMetricStrip>
        <MetricCard label="Azioni rapide" value={4} sub="Ingressi principali per l'operatore" />
        <MetricCard label="Modalita" value={isOnline ? "Online" : "Offline"} sub="Stato connettivita browser" variant={isOnline ? "success" : "warning"} />
        <MetricCard label="Bozze locali" value="IDB" sub="Persistenza offline in IndexedDB" />
      </OperazioniMetricStrip>

      <MiniAppQuickOperationsPanel />

      <MiniAppQuickAccessPanel />
    </div>
  );
}

export default function MiniAppPage() {
  return (
    <OperazioniModulePage
      title="Mini-app"
      description="Interfaccia mobile-first per operatori sul campo."
      breadcrumb="Operatori"
    >
      {() => <MiniAppContent />}
    </OperazioniModulePage>
  );
}
