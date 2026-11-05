import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib/presentation";
import type { AnprSubjectStatus } from "@/types/api";

type AnprStatusCardHeaderProps = {
  canSync: boolean;
  runAction: (action: "alive" | "death_date") => Promise<void>;
  actionsDisabled: boolean;
  syncingAlive: boolean;
  syncingDeathDate: boolean;
};

type AnprStatusCardDetailsProps = {
  status: AnprSubjectStatus | null;
  statusMeta: { label: string; variant: "success" | "danger" | "warning" | "neutral" };
  loadingStatus: boolean;
  lastCheckAt: string | null | undefined;
};

function getDeathOutcomeText(status: AnprSubjectStatus | null, loadingStatus: boolean) {
  if (loadingStatus) {
    return "Caricamento...";
  }
  if (status?.data_decesso) {
    return `Data decesso: ${status.data_decesso}`;
  }
  if (status?.stato_anpr === "not_found_anpr") {
    return "Non determinabile: soggetto non presente in ANPR.";
  }
  if (status?.stato_anpr === "cancelled_anpr") {
    return "Non determinabile: posizione ANPR cancellata.";
  }
  return "Nessuna data decesso disponibile";
}

export function AnprStatusCardHeader({ canSync, runAction, actionsDisabled, syncingAlive, syncingDeathDate }: AnprStatusCardHeaderProps) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <p className="text-sm font-semibold text-[#1D4E35]">Verifica ANPR</p>
        <p className="mt-1 text-xs leading-5 text-gray-600">Stato di riscontro anagrafico su PDND/ANPR per il soggetto selezionato.</p>
      </div>
      {canSync ? (
        <div className="flex flex-wrap gap-2">
          <button
            className="btn-primary min-w-36"
            type="button"
            onClick={() => void runAction("alive")}
            disabled={actionsDisabled}
          >
            {syncingAlive ? "Verifica in corso..." : "Verifica se vivo"}
          </button>
          <button
            className="rounded-xl border border-[#1D4E35]/20 bg-white px-4 py-2 text-sm font-semibold text-[#1D4E35] transition hover:bg-[#f3f8f4] disabled:cursor-not-allowed disabled:opacity-60"
            type="button"
            onClick={() => void runAction("death_date")}
            disabled={actionsDisabled}
          >
            {syncingDeathDate ? "Calcolo in corso..." : "Verifica data morte"}
          </button>
        </div>
      ) : null}
    </div>
  );
}

export function AnprStatusCardDetails({ status, statusMeta, loadingStatus, lastCheckAt }: AnprStatusCardDetailsProps) {
  return (
    <>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Badge variant={statusMeta.variant}>
          {status?.stato_anpr === "deceased" ? "⚠️ " : ""}
          {statusMeta.label}
        </Badge>
        {status?.anpr_id ? <span className="text-xs font-medium uppercase tracking-[0.14em] text-gray-500">idANPR {status.anpr_id}</span> : null}
      </div>

      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <div className="rounded-xl border border-white/70 bg-white px-3 py-2">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-gray-500">Ultimo controllo</p>
          <p className="mt-1 text-sm text-gray-800">
            {loadingStatus ? "Caricamento..." : lastCheckAt ? formatDateTime(lastCheckAt) : "Mai verificato"}
          </p>
        </div>
        <div className="rounded-xl border border-white/70 bg-white px-3 py-2">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-gray-500">Esito decesso</p>
          <p className="mt-1 text-sm text-gray-800">
            {getDeathOutcomeText(status, loadingStatus)}
          </p>
          {status?.luogo_decesso_comune ? <p className="mt-1 text-xs text-gray-500">Comune: {status.luogo_decesso_comune}</p> : null}
        </div>
      </div>
    </>
  );
}
