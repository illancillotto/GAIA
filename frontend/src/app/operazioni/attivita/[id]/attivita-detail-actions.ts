import type { AttivitaDetailState } from "@/app/operazioni/attivita/[id]/use-attivita-detail-state";
import { getActivityGpsViewer } from "@/features/operazioni/api/client";

export function createGpsViewerActions(state: AttivitaDetailState, activityId: string) {
  async function openGpsViewer() {
    try {
      const data = await getActivityGpsViewer(activityId);
      if (!data) {
        state.setError("Viewer GPS non disponibile per questa attività");
        return;
      }
      state.setGpsViewer(data as Record<string, unknown>);
      state.setGpsViewerOpen(true);
    } catch (e) {
      state.setError(e instanceof Error ? e.message : "Errore caricamento viewer GPS");
    }
  }

  return {
    openGpsViewer,
  };
}
