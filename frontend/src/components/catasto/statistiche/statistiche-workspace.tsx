"use client";

import type { ComponentType } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import { CatastoPage } from "@/components/catasto/catasto-page";
import CatastoColturePage from "@/components/catasto/statistiche/colture-view";
import CatastoDistrettiPage from "@/components/catasto/statistiche/distretti-view";
import CatastoIndiciPage from "@/components/catasto/statistiche/indici-view";
import CatastoDashboardPage from "@/components/catasto/statistiche/panoramica-view";
import { cn } from "@/lib/cn";

export const STATISTICHE_PATH = "/catasto/statistiche";

type StatisticheTab = {
  key: string;
  label: string;
  description: string;
  View: ComponentType;
};

// Legacy routes /catasto, /catasto/distretti, /catasto/colture and /catasto/indici
// redirect to these tabs (next.config.mjs).
export const STATISTICHE_TABS: StatisticheTab[] = [
  {
    key: "distretti",
    label: "Distretti",
    description: "Priorità, carico anomalie e peso economico dei distretti per anno campagna.",
    View: CatastoDistrettiPage,
  },
  {
    key: "colture",
    label: "Colture",
    description: "Incroci per coltura tra ruolo, consumi idrici e rapporto costo/consumo.",
    View: CatastoColturePage,
  },
  {
    key: "indici",
    label: "Indici",
    description: "Classificazione dei distretti per indice irriguo, colture prevalenti, superfici e importi ruolo.",
    View: CatastoIndiciPage,
  },
  {
    key: "panoramica",
    label: "Panoramica",
    description: "Copertura dati, ruolo, anomalie, distretti e stato import del Catasto.",
    View: CatastoDashboardPage,
  },
];

export function resolveStatisticheTab(value: string | null): StatisticheTab {
  return STATISTICHE_TABS.find((tab) => tab.key === value) ?? STATISTICHE_TABS[0];
}

export function StatisticheWorkspace() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const activeTab = resolveStatisticheTab(searchParams.get("tab"));
  const ActiveView = activeTab.View;

  return (
    <CatastoPage
      title="Statistiche"
      description={activeTab.description}
      breadcrumb={`Catasto / Statistiche / ${activeTab.label}`}
      requiredModule="catasto"
    >
      <nav
        aria-label="Sezioni statistiche Catasto"
        className="flex flex-wrap gap-2 rounded-2xl border border-gray-100 bg-white p-2 shadow-sm"
        role="tablist"
      >
        {STATISTICHE_TABS.map((tab) => {
          const isActive = tab.key === activeTab.key;
          return (
            <button
              key={tab.key}
              aria-selected={isActive}
              className={cn(
                "rounded-xl px-4 py-2 text-sm font-medium transition",
                isActive ? "bg-[#EAF3E8] text-[#1D4E35]" : "text-gray-600 hover:bg-gray-50 hover:text-gray-900",
              )}
              onClick={() => router.replace(`${STATISTICHE_PATH}?tab=${tab.key}`, { scroll: false })}
              role="tab"
              type="button"
            >
              {tab.label}
            </button>
          );
        })}
      </nav>
      <div role="tabpanel" aria-label={activeTab.label}>
        <ActiveView />
      </div>
    </CatastoPage>
  );
}
