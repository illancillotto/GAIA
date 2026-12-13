"use client";

import { RiordinoModulePage } from "@/components/riordino/module-page";

import { DocumentTypesCard, IssueTypesCard } from "./config-type-cards";
import { createRiordinoConfigActions, useRiordinoConfigData } from "./use-riordino-config-data";

export default function RiordinoConfigPage() {
  const config = useRiordinoConfigData();
  const actions = createRiordinoConfigActions(config);

  return (
    <RiordinoModulePage
      title="Configurazione Riordino"
      description="Gestione tipologie documento, tipologie issue e comuni gia presenti nel dominio Riordino."
      breadcrumb="Riordino"
      requiredSection="riordino.config"
      requiredRoles={["admin", "super_admin"]}
    >
      {config.error ? (
        <article className="panel-card border border-red-100 bg-red-50/60">
          <p className="text-sm font-medium text-red-700">Errore configurazione</p>
          <p className="mt-1 text-sm text-red-600">{config.error}</p>
        </article>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-2">
        <DocumentTypesCard config={config} actions={actions} />

        <IssueTypesCard config={config} actions={actions} />
      </div>

      <article className="panel-card">
        <p className="section-title">Comuni rilevati</p>
        <p className="section-copy mt-1">L&apos;elenco deriva dalle pratiche presenti nel dominio.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {config.municipalities.length === 0 ? (
            <p className="text-sm text-gray-500">Nessun comune disponibile.</p>
          ) : (
            config.municipalities.map((item) => (
              <span key={item} className="rounded-full bg-[#EAF3E8] px-3 py-1 text-sm text-[#1D4E35]">
                {item}
              </span>
            ))
          )}
        </div>
      </article>
    </RiordinoModulePage>
  );
}
