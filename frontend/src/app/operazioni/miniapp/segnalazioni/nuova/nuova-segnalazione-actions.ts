import { createReport } from "@/features/operazioni/api/client";
import { generateDraftId, markDraftPending, saveDraft } from "@/features/operazioni/utils/offline-drafts";
import { errorMessageOr } from "@/lib/presentation";

import type { NuovaSegnalazioneFormState } from "./use-nuova-segnalazione-form";

export function createNuovaSegnalazioneActions(form: NuovaSegnalazioneFormState) {
  const reportReferences = { category_id: form.categoryId, severity_id: form.severityId, team_id: form.teamId || null, vehicle_id: form.vehicleId || null };

  async function saveOfflineDraft() {
    const draftId = generateDraftId();
    await saveDraft({
      id: draftId,
      type: "report",
      data: { ...reportReferences, title: form.title, description: form.description || null },
    });
    await markDraftPending(draftId);
    form.setFeedback("Segnalazione salvata in bozza locale e marcata per sincronizzazione.");
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    form.setError(null);
    form.setFeedback(null);
    if (!form.categoryId || !form.severityId || !form.title.trim()) {
      form.setError("Compila categoria, gravità e titolo.");
      return;
    }
    if (!form.isOnline) {
      await saveOfflineDraft();
      return;
    }
    try {
      form.setIsSubmitting(true);
      const response = await createReport({ ...reportReferences, title: form.title.trim(), description: form.description.trim() || null });
      const reportNumber = String(((response as { report?: { report_number?: string } }).report?.report_number) ?? "");
      form.setFeedback(`Segnalazione creata ${reportNumber}.`);
      form.setCategoryId("");
      form.setSeverityId("");
      form.setTeamId("");
      form.setVehicleId("");
      form.setTitle("");
      form.setDescription("");
    } catch (submitError) {
      form.setError(errorMessageOr(submitError, "Errore creazione segnalazione"));
    } finally {
      form.setIsSubmitting(false);
    }
  }

  return {
    handleSubmit,
  };
}
