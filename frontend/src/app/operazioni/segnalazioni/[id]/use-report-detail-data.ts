import { useCallback, useEffect, useState } from "react";

import { downloadAttachment, getAttachmentPreviewData, getReport, getReportAttachments } from "@/features/operazioni/api/client";
import { errorMessageOr } from "@/lib/presentation";

import { textOr } from "./report-detail-format";

type PreviewState = { title: string; url: string | null; mimeType: string; textContent?: string | null };

function revokePreviewUrl(previewState: PreviewState | null) {
  if (previewState?.url) {
    URL.revokeObjectURL(previewState.url);
  }
}

// Report detail state: report and attachments loading, error and attachment preview (with object URL cleanup).
export function useReportDetailData(reportId: string) {
  const [report, setReport] = useState<Record<string, unknown> | null>(null);
  const [attachments, setAttachments] = useState<Record<string, unknown>[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [previewState, setPreviewState] = useState<PreviewState | null>(null);

  const loadReport = useCallback(async () => {
    try {
      const data = await getReport(reportId);
      const attachmentsData = await getReportAttachments(reportId).catch(() => []);
      setReport(data);
      setAttachments(Array.isArray(attachmentsData) ? attachmentsData : []);
      setError(null);
    } catch (e) {
      setError(errorMessageOr(e, "Errore caricamento segnalazione"));
    } finally {
      setLoading(false);
    }
  }, [reportId]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  useEffect(() => {
    return () => {
      revokePreviewUrl(previewState);
    };
  }, [previewState]);

  return {
    report,
    attachments,
    error,
    setError,
    loading,
    previewState,
    setPreviewState,
  };
}

type ReportDetailData = ReturnType<typeof useReportDetailData>;

// Attachment preview, download and preview close handlers of the report detail page.
export function createReportDetailActions(detail: ReportDetailData) {
  async function openAttachmentPreview(attachment: Record<string, unknown>) {
    try {
      revokePreviewUrl(detail.previewState);
      const data = await getAttachmentPreviewData(String(attachment.id));
      const url = data.textContent != null ? null : URL.createObjectURL(data.blob);
      detail.setPreviewState({
        title: String(attachment.original_filename ?? data.filename ?? "Allegato"),
        url,
        mimeType: data.mimeType,
        textContent: data.textContent ?? null,
      });
    } catch (e) {
      detail.setError(errorMessageOr(e, "Errore anteprima allegato"));
    }
  }

  function downloadReportAttachment(attachment: Record<string, unknown>) {
    void downloadAttachment(
      String(attachment.id),
      textOr(attachment.original_filename, "attachment"),
    ).catch((e) =>
      detail.setError(errorMessageOr(e, "Errore download allegato")),
    );
  }

  function closePreview() {
    revokePreviewUrl(detail.previewState);
    detail.setPreviewState(null);
  }

  return {
    openAttachmentPreview,
    downloadReportAttachment,
    closePreview,
  };
}
