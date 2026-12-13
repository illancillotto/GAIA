import type { NuovaAttivitaFormState } from "@/app/operazioni/miniapp/attivita/nuova/use-nuova-attivita-form";
import { startActivity } from "@/features/operazioni/api/client";
import { generateDraftId, markDraftPending, saveDraft } from "@/features/operazioni/utils/offline-drafts";
import { errorMessageOr } from "@/lib/presentation";

export function createNuovaAttivitaActions(form: NuovaAttivitaFormState, currentUserId: number) {
  function buildActivityPayload() {
    return {
      activity_catalog_id: form.activityCatalogId,
      operator_user_id: currentUserId,
      team_id: form.teamId || null,
      vehicle_id: form.vehicleId || null,
      text_note: form.textNote || null,
      started_at: new Date().toISOString(),
    };
  }

  async function saveOfflineDraft() {
    const draftId = generateDraftId();
    await saveDraft({
      id: draftId,
      type: "activity",
      data: buildActivityPayload(),
    });
    await markDraftPending(draftId);
    form.setFeedback("Attività salvata in bozza locale e marcata per sincronizzazione.");
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    form.setError(null);
    form.setFeedback(null);

    if (!form.activityCatalogId) {
      form.setError("Seleziona un'attività.");
      return;
    }
    if (form.selectedCatalog?.requires_vehicle && !form.vehicleId) {
      form.setError("Questa attività richiede un mezzo.");
      return;
    }
    if (form.selectedCatalog?.requires_note && !form.textNote.trim()) {
      form.setError("Questa attività richiede una nota.");
      return;
    }

    if (!form.isOnline) {
      await saveOfflineDraft();
      return;
    }

    try {
      form.setIsSubmitting(true);
      const response = await startActivity(buildActivityPayload());
      form.setFeedback(`Attività avviata con ID ${String((response as { id?: string }).id ?? "")}.`);
      form.setActivityCatalogId("");
      form.setTeamId("");
      form.setVehicleId("");
      form.setTextNote("");
    } catch (submitError) {
      form.setError(errorMessageOr(submitError, "Errore avvio attività"));
    } finally {
      form.setIsSubmitting(false);
    }
  }

  return {
    handleSubmit,
  };
}
