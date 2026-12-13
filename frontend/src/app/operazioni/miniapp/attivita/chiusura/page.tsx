"use client";

import {
  OperazioniBreadcrumb,
  OperazioniCollectionPanel,
  OperazioniDetailHero,
  OperazioniHeroNotice,
} from "@/components/operazioni/collection-layout";
import { OperazioniModulePage } from "@/components/operazioni/operazioni-module-page";

import { createChiudiAttivitaActions } from "./chiudi-attivita-actions";
import { ChiudiAttivitaForm } from "./chiudi-attivita-form";
import { OpenActivitiesPanel } from "./open-activities-panel";
import { useChiudiAttivitaState } from "./use-chiudi-attivita-state";

const connectionCopy = {
  online: {
    status: "Online",
    tone: "bg-emerald-50 text-emerald-700",
    notice: "La chiusura verrà inviata subito al backend.",
    submitLabel: "Chiudi attività",
  },
  offline: {
    status: "Offline",
    tone: "bg-amber-50 text-amber-700",
    notice: "La chiusura verrà salvata come bozza locale in attesa di sincronizzazione.",
    submitLabel: "Salva bozza offline",
  },
};

function ChiudiAttivitaContent({ currentUserId }: { currentUserId: number }) {
  const state = useChiudiAttivitaState(currentUserId);
  const actions = createChiudiAttivitaActions(state);

  const connection = state.isOnline ? connectionCopy.online : connectionCopy.offline;

  return (
    <div className="page-stack">
      <OperazioniBreadcrumb items={[{ label: "Operazioni", href: "/operazioni" }, { label: "Mini-app", href: "/operazioni/miniapp" }, { label: "Chiudi attività" }]} />
      <OperazioniDetailHero eyebrow="Quick stop" title="Chiusura attività in corso" description="Seleziona una delle attività ancora aperte e registra la chiusura con nota finale e invio in revisione." status={connection.status} statusTone={connection.tone}>
        <OperazioniHeroNotice title="Stato coda" description={connection.notice} />
      </OperazioniDetailHero>
      <OpenActivitiesPanel activities={state.activities} isLoading={state.isLoading} selectedId={state.selectedId} onSelect={state.setSelectedId} />
      <OperazioniCollectionPanel title="Conferma chiusura" description="Nota finale e scelta di invio in revisione o salvataggio come bozza." count={state.selectedId ? 1 : 0}>
        <ChiudiAttivitaForm
          selectedId={state.selectedId}
          textNote={state.textNote}
          setTextNote={state.setTextNote}
          submitForReview={state.submitForReview}
          setSubmitForReview={state.setSubmitForReview}
          isSubmitting={state.isSubmitting}
          feedback={state.feedback}
          error={state.error}
          submitLabel={connection.submitLabel}
          handleSubmit={actions.handleSubmit}
        />
      </OperazioniCollectionPanel>
    </div>
  );
}

export default function MiniAppChiudiAttivitaPage() {
  return (
    <OperazioniModulePage title="Chiudi attività" description="Chiusura rapida delle attività in corso dalla mini-app." breadcrumb="Mini-app">
      {({ currentUser }) => <ChiudiAttivitaContent currentUserId={currentUser.id} />}
    </OperazioniModulePage>
  );
}
