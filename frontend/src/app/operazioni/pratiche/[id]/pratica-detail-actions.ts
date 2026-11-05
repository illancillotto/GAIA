import type { PraticaDetailState } from "@/app/operazioni/pratiche/[id]/use-pratica-detail-state";
import {
  acknowledgeCase,
  assignCase,
  closeCase,
  getAttachmentPreviewData,
  reopenCase,
  resolveCase,
  startCase,
} from "@/features/operazioni/api/client";

export type CaseAction = "assign" | "acknowledge" | "start" | "resolve" | "close" | "reopen";

// API call behind each transition; "assign" also receives the current user as assignee.
const caseActionRequests: Record<CaseAction, (caseId: string, data: Record<string, unknown>) => Promise<unknown>> = {
  assign: assignCase,
  acknowledge: acknowledgeCase,
  start: startCase,
  resolve: resolveCase,
  close: closeCase,
  reopen: reopenCase,
};

export function createAttachmentPreviewActions(state: PraticaDetailState) {
  async function openAttachmentPreview(attachment: Record<string, unknown>) {
    try {
      if (state.previewState?.url) {
        URL.revokeObjectURL(state.previewState.url);
      }
      const data = await getAttachmentPreviewData(String(attachment.id));
      const url = data.textContent != null ? null : URL.createObjectURL(data.blob);
      state.setPreviewState({
        title: String(attachment.original_filename ?? data.filename ?? "Allegato"),
        url,
        mimeType: data.mimeType,
        textContent: data.textContent ?? null,
      });
    } catch (e) {
      state.setError(e instanceof Error ? e.message : "Errore anteprima allegato");
    }
  }

  function closePreview() {
    if (state.previewState?.url) {
      URL.revokeObjectURL(state.previewState.url);
    }
    state.setPreviewState(null);
  }

  return {
    openAttachmentPreview,
    closePreview,
  };
}

export function createCaseActions(state: PraticaDetailState, caseId: string, currentUserId: number) {
  async function runCaseAction(action: CaseAction) {
    try {
      state.setIsSubmitting(true);
      const notePayload =
        action === "resolve" || action === "close"
          ? { resolution_note: state.actionNote, note: state.actionNote }
          : { note: state.actionNote };

      const payload = action === "assign" ? { assigned_to_user_id: currentUserId, ...notePayload } : notePayload;
      await caseActionRequests[action](caseId, payload);

      state.setActionNote("");
      await state.loadCase();
    } catch (e) {
      state.setError(e instanceof Error ? e.message : "Errore aggiornamento pratica");
    } finally {
      state.setIsSubmitting(false);
    }
  }

  return {
    runCaseAction,
  };
}
