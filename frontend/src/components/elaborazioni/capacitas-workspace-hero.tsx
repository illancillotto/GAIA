import {
  ElaborazioneHero,
  ElaborazioneMiniStat,
  ElaborazioneNoticeCard,
} from "@/components/elaborazioni/module-chrome";
import { UsersIcon } from "@/components/ui/icons";
import type {
  CapacitasAnagraficaHistoryImportJob,
  CapacitasCredential,
  CapacitasParticelleSyncJob,
  CapacitasTerreniBatchItemInput,
  CapacitasTerreniJob,
} from "@/types/api";

interface CapacitasWorkspaceHeroProps {
  embedded: boolean;
  operationalError: string | null;
  setSettingsModalOpen: (open: boolean) => void;
  activeCredentialsCount: number;
  credentials: CapacitasCredential[];
  particelleJobs: CapacitasParticelleSyncJob[];
  particelleJobsInFlight: boolean;
  historyJobs: CapacitasAnagraficaHistoryImportJob[];
  historyJobsInFlight: boolean;
  terreniJobs: CapacitasTerreniJob[];
  jobsInFlight: boolean;
  terreniBatchItems: CapacitasTerreniBatchItemInput[];
}

export function CapacitasWorkspaceHero({
  embedded,
  operationalError,
  setSettingsModalOpen,
  activeCredentialsCount,
  credentials,
  particelleJobs,
  particelleJobsInFlight,
  historyJobs,
  historyJobsInFlight,
  terreniJobs,
  jobsInFlight,
  terreniBatchItems,
}: CapacitasWorkspaceHeroProps) {
  return (
    <ElaborazioneHero
      compact={embedded}
      badge={
        <>
          <UsersIcon className="h-3.5 w-3.5" />
          Moduli Capacitas
        </>
      }
      title={embedded ? "Capacitas" : "Moduli Capacitas per GAIA"}
      description={
        embedded
          ? "Avvia job di sincronizzazione e controlla lo stato usando il pool credenziali."
          : "La ricerca anagrafica puntuale è stata rimossa da questa vista: il workspace ora concentra le operazioni di sync e import che popolano GAIA."
      }
      actions={
        operationalError ? (
          <ElaborazioneNoticeCard compact={embedded} title="Errore operativo" description={operationalError} tone="danger" />
        ) : (
          <>
            <ElaborazioneNoticeCard
              compact={embedded}
              title="Credenziali dedicate"
              description="Se non selezioni un account manualmente, il backend sceglie una credenziale attiva nella finestra oraria corretta."
            />
            <button className="btn-secondary" onClick={() => setSettingsModalOpen(true)} type="button">
              Apri Credenziali
            </button>
          </>
        )
      }
    >
      <div className="grid gap-3 sm:grid-cols-4">
        <ElaborazioneMiniStat compact={embedded} eyebrow="Pool" value={`${activeCredentialsCount}/${credentials.length}`} description="Account attivi sul totale configurato." />
        <ElaborazioneMiniStat compact={embedded} eyebrow="Sync particelle" value={particelleJobs.length} description={particelleJobsInFlight ? "Job particelle in corso." : "Job particelle registrati."} tone={particelleJobsInFlight ? "warning" : "default"} />
        <ElaborazioneMiniStat compact={embedded} eyebrow="Storico" value={historyJobs.length} description={historyJobsInFlight ? "Import storico in corso." : "Job storico registrati."} tone={historyJobsInFlight ? "warning" : "default"} />
        <ElaborazioneMiniStat compact={embedded} eyebrow="Terreni" value={terreniJobs.length} description={jobsInFlight ? "Job Terreni in corso." : `${terreniBatchItems.length} righe in preview.`} tone={jobsInFlight ? "warning" : terreniBatchItems.length > 0 ? "success" : "default"} />
      </div>
    </ElaborazioneHero>
  );
}
