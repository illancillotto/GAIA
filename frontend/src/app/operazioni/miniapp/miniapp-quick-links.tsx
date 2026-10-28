import {
  OperazioniCollectionPanel,
  OperazioniList,
  OperazioniListLink,
} from "@/components/operazioni/collection-layout";
import { AlertTriangleIcon, RefreshIcon, TruckIcon } from "@/components/ui/icons";

export function MiniAppQuickOperationsPanel() {
  return (
    <OperazioniCollectionPanel
      title="Operazioni rapide"
      description="Ingressi principali per il lavoro sul campo, progettati per touch e consultazione rapida."
      count={4}
    >
      <OperazioniList>
        <OperazioniListLink
          href="/operazioni/miniapp/attivita/nuova"
          title="Avvia attività"
          meta="Seleziona e avvia una nuova attività operativa"
          status="Flusso rapido"
          statusTone="bg-sky-50 text-sky-700"
          aside={<RefreshIcon className="h-4 w-4 text-[#1D4E35]" />}
        />
        <OperazioniListLink
          href="/operazioni/miniapp/attivita/chiusura"
          title="Chiudi attività"
          meta="Registra la chiusura dell'attività in corso"
          status="Checklist finale"
          statusTone="bg-amber-50 text-amber-700"
          aside={<TruckIcon className="h-4 w-4 text-[#1D4E35]" />}
        />
        <OperazioniListLink
          href="/operazioni/miniapp/segnalazioni/nuova"
          title="Nuova segnalazione"
          meta="Crea una segnalazione direttamente dal campo"
          status="Report immediato"
          statusTone="bg-rose-50 text-rose-700"
          aside={<AlertTriangleIcon className="h-4 w-4 text-[#1D4E35]" />}
        />
        <OperazioniListLink
          href="/operazioni/miniapp/liste"
          title="Liste personali"
          meta="Attività aperte, segnalazioni inviate e pratiche assegnate"
          status="Workset"
          statusTone="bg-emerald-50 text-emerald-700"
          aside={<TruckIcon className="h-4 w-4 text-[#1D4E35]" />}
        />
      </OperazioniList>
    </OperazioniCollectionPanel>
  );
}

export function MiniAppQuickAccessPanel() {
  return (
    <OperazioniCollectionPanel
      title="Accesso rapido"
      description="Link di appoggio per bozze locali e rientro alla dashboard desktop."
      count={2}
    >
      <OperazioniList>
        <OperazioniListLink
          href="/operazioni/miniapp/bozze"
          title="Bozze locali"
          meta="Gestione salvataggi offline e sincronizzazione differita"
          status="Offline queue"
          statusTone="bg-amber-50 text-amber-700"
        />
        <OperazioniListLink
          href="/operazioni"
          title="Dashboard operazioni"
          meta="Torna alla console principale del modulo"
          status="Desktop"
          statusTone="bg-emerald-50 text-emerald-700"
        />
      </OperazioniList>
    </OperazioniCollectionPanel>
  );
}
