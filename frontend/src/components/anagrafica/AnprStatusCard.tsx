"use client";

import { cn } from "@/lib/cn";
import { getUtenzeAnprStatus, verifyUtenzeAnprAlive, verifyUtenzeAnprDeathDate } from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import type { AnprSubjectStatus, AnprSyncResult } from "@/types/api";

import { AnprStatusCardDetails, AnprStatusCardHeader } from "./anpr-status-card-sections";
import { useAnprStatusCardState } from "./use-anpr-status-card-state";

type AnprStatusCardProps = {
  subjectId: string;
  initialStatus?: AnprSubjectStatus;
  onStatusUpdated?: (status: AnprSubjectStatus) => void;
};

function buildStatusFromSyncResult(current: AnprSubjectStatus | null, result: AnprSyncResult): AnprSubjectStatus {
  const checkedAt = new Date().toISOString();

  return {
    subject_id: result.subject_id,
    anpr_id: result.anpr_id,
    stato_anpr:
      result.esito === "not_found"
        ? "not_found_anpr"
        : result.esito === "cancelled"
          ? "cancelled_anpr"
          : result.esito === "alive" || result.esito === "deceased" || result.esito === "error"
            ? result.esito
            : current?.stato_anpr ?? "unknown",
    data_decesso: result.data_decesso,
    luogo_decesso_comune: current?.luogo_decesso_comune ?? null,
    last_anpr_check_at: checkedAt,
    last_c030_check_at: result.esito === "not_found" || result.esito === "cancelled" ? checkedAt : current?.last_c030_check_at ?? null,
  };
}

function getStatusMeta(status: AnprSubjectStatus["stato_anpr"]) {
  switch (status) {
    case "alive":
      return { label: "Vivo", variant: "success" as const };
    case "deceased":
      return { label: "Attenzione: deceduto", variant: "danger" as const };
    case "not_found_anpr":
      return { label: "Non trovato in ANPR", variant: "warning" as const };
    case "cancelled_anpr":
      return { label: "Cancellato in ANPR", variant: "warning" as const };
    case "error":
      return { label: "Errore ANPR", variant: "danger" as const };
    case "unknown":
    default:
      return { label: "Stato ANPR sconosciuto", variant: "neutral" as const };
  }
}

export function AnprStatusCard({ subjectId, initialStatus, onStatusUpdated }: AnprStatusCardProps) {
  const card = useAnprStatusCardState({ subjectId, initialStatus, onStatusUpdated });

  const statusMeta = getStatusMeta(card.status?.stato_anpr ?? null);
  const lastCheckAt = card.status?.last_anpr_check_at ?? card.status?.last_c030_check_at;
  const actionsDisabled = card.syncingAlive || card.syncingDeathDate || card.loadingStatus;

  async function runAction(action: "alive" | "death_date") {
    const currentToken = getStoredAccessToken();
    if (!currentToken) {
      card.setToast({ tone: "danger", message: "Sessione non disponibile. Effettua di nuovo il login." });
      return;
    }

    const [verify, setSyncing] =
      action === "alive" ? [verifyUtenzeAnprAlive, card.setSyncingAlive] : [verifyUtenzeAnprDeathDate, card.setSyncingDeathDate];
    setSyncing(true);
    try {
      const result = await verify(currentToken, subjectId);
      card.setStatus((current) => buildStatusFromSyncResult(current, result));
      card.setToast({ tone: result.success ? "success" : "danger", message: result.message });
      try {
        const refreshed = await getUtenzeAnprStatus(currentToken, subjectId);
        card.setStatus(refreshed);
        onStatusUpdated?.(refreshed);
      } catch {
        // Keep optimistic local state when the refresh fails.
      }
    } catch (error) {
      card.setToast({
        tone: "danger",
        message: error instanceof Error ? error.message : "Errore durante la verifica ANPR",
      });
    } finally {
      setSyncing(false);
    }
  }

  return (
    <div className="rounded-2xl border border-[#d8e2d8] bg-[#f8fbf7] p-3 md:col-span-2">
      <AnprStatusCardHeader
        canSync={card.canSync}
        runAction={runAction}
        actionsDisabled={actionsDisabled}
        syncingAlive={card.syncingAlive}
        syncingDeathDate={card.syncingDeathDate}
      />

      <AnprStatusCardDetails
        status={card.status}
        statusMeta={statusMeta}
        loadingStatus={card.loadingStatus}
        lastCheckAt={lastCheckAt}
      />

      {card.toast ? (
        <div
          className={cn(
            "mt-4 rounded-xl border px-4 py-3 text-sm",
            card.toast.tone === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-700",
          )}
        >
          {card.toast.message}
        </div>
      ) : null}
    </div>
  );
}
