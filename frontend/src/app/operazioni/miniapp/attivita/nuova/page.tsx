"use client";

import { createNuovaAttivitaActions } from "@/app/operazioni/miniapp/attivita/nuova/nuova-attivita-actions";
import { NuovaAttivitaForm } from "@/app/operazioni/miniapp/attivita/nuova/nuova-attivita-form";
import { useNuovaAttivitaForm } from "@/app/operazioni/miniapp/attivita/nuova/use-nuova-attivita-form";
import {
  OperazioniBreadcrumb,
  OperazioniCollectionPanel,
  OperazioniDetailHero,
  OperazioniHeroNotice,
} from "@/components/operazioni/collection-layout";
import { OperazioniModulePage } from "@/components/operazioni/operazioni-module-page";

const connectionCopy = {
  online: {
    status: "Online",
    tone: "bg-emerald-50 text-emerald-700",
    notice: "L'attività viene inviata subito al backend.",
    submitLabel: "Avvia attività",
  },
  offline: {
    status: "Offline",
    tone: "bg-amber-50 text-amber-700",
    notice: "L'attività verra salvata come bozza locale in attesa di sincronizzazione.",
    submitLabel: "Salva bozza offline",
  },
};

function NuovaAttivitaContent({ currentUserId }: { currentUserId: number }) {
  const form = useNuovaAttivitaForm();
  const connection = form.isOnline ? connectionCopy.online : connectionCopy.offline;
  const actions = createNuovaAttivitaActions(form, currentUserId);

  return (
    <div className="page-stack">
      <OperazioniBreadcrumb
        items={[
          { label: "Operazioni", href: "/operazioni" },
          { label: "Mini-app", href: "/operazioni/miniapp" },
          { label: "Avvia attività" },
        ]}
      />
      <OperazioniDetailHero
        eyebrow="Quick start"
        title="Avvio attività dal campo"
        description="Compila il minimo necessario per aprire una nuova attività o salvarla in locale quando sei offline."
        status={connection.status}
        statusTone={connection.tone}
      >
        <OperazioniHeroNotice
          title="Comportamento invio"
          description={connection.notice}
        />
      </OperazioniDetailHero>
      <OperazioniCollectionPanel title="Nuova attività" description="Catalogo, team, mezzo e nota iniziale in un form adatto all'uso operativo." count={form.catalog.length}>
        <NuovaAttivitaForm
          catalog={form.catalog}
          teams={form.teams}
          vehicles={form.vehicles}
          activityCatalogId={form.activityCatalogId}
          setActivityCatalogId={form.setActivityCatalogId}
          teamId={form.teamId}
          setTeamId={form.setTeamId}
          vehicleId={form.vehicleId}
          setVehicleId={form.setVehicleId}
          textNote={form.textNote}
          setTextNote={form.setTextNote}
          isSubmitting={form.isSubmitting}
          feedback={form.feedback}
          error={form.error}
          submitLabel={connection.submitLabel}
          handleSubmit={actions.handleSubmit}
        />
      </OperazioniCollectionPanel>
    </div>
  );
}

export default function MiniAppNuovaAttivitaPage() {
  return (
    <OperazioniModulePage title="Avvia attività" description="Creazione rapida di una nuova attività operativa da mini-app." breadcrumb="Mini-app">
      {({ currentUser }) => <NuovaAttivitaContent currentUserId={currentUser.id} />}
    </OperazioniModulePage>
  );
}
