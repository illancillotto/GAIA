import { stopActivity } from "@/features/operazioni/api/client";
import { generateDraftId, markDraftPending, saveDraft } from "@/features/operazioni/utils/offline-drafts";
import { errorMessageOr } from "@/lib/presentation";

import type { ChiudiAttivitaState } from "./use-chiudi-attivita-state";

export function createChiudiAttivitaActions(state: ChiudiAttivitaState) {
  function stopPayload() {
    return { ended_at: new Date().toISOString(), text_note: state.textNote || null, submit_for_review: state.submitForReview };
  }

  async function saveOfflineDraft() {
    const draftId = generateDraftId();
    await saveDraft({
      id: draftId,
      type: "activity",
      data: { activity_id: state.selectedId, ...stopPayload(), action: "stop" },
    });
    await markDraftPending(draftId);
    state.setFeedback("Chiusura attività salvata come bozza locale.");
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    state.setError(null);
    state.setFeedback(null);
    if (!state.selectedId) {
      state.setError("Seleziona un'attività da chiudere.");
      return;
    }
    if (!state.isOnline) {
      await saveOfflineDraft();
      return;
    }
    try {
      state.setIsSubmitting(true);
      await stopActivity(state.selectedId, stopPayload());
      state.setFeedback("Attività chiusa correttamente.");
    } catch (submitError) {
      state.setError(errorMessageOr(submitError, "Errore chiusura attività"));
    } finally {
      state.setIsSubmitting(false);
    }
  }

  return {
    handleSubmit,
  };
}
