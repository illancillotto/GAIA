import { getAttachmentPreviewData } from "@/features/operazioni/api/client";

export type AttachmentPreviewState = { title: string; url: string | null; mimeType: string; textContent?: string | null } | null;

// Detail page state used by the preview handlers (pratica and attività detail pages).
type AttachmentPreviewHost = {
  previewState: AttachmentPreviewState;
  setPreviewState: (previewState: AttachmentPreviewState) => void;
  setError: (error: string | null) => void;
};

export function createAttachmentPreviewActions(state: AttachmentPreviewHost) {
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
