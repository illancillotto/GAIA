"use client";

import { ElaborazioneOperationMessage } from "@/components/elaborazioni/operation-message";
import type { ElaborazioneBatchDetail } from "@/types/api";

type BatchRequest = ElaborazioneBatchDetail["requests"][number];

type BatchRequestDetailsCellProps = {
  request: BatchRequest;
  artifactBusy: boolean;
  previewLoading: boolean | undefined;
  previewUrl: string | undefined;
  onDownloadArtifacts: (requestId: string) => Promise<void>;
  onOpenPreview: (request: BatchRequest) => Promise<void>;
};

function getArtifactActionClassName(disabled = false): string {
  return [
    "inline-flex items-center rounded-full border px-3 py-1.5 text-xs font-semibold transition",
    disabled
      ? "cursor-not-allowed border-gray-200 bg-gray-100 text-gray-400"
      : "border-[#cfe0d5] bg-[#f3f8f4] text-[#1D4E35] hover:border-[#1D4E35] hover:bg-[#e8f2eb]",
  ].join(" ");
}

export function BatchRequestDetailsCell({
  request,
  artifactBusy,
  previewLoading,
  previewUrl,
  onDownloadArtifacts,
  onOpenPreview,
}: BatchRequestDetailsCellProps) {
  return (
    <td className="text-xs text-gray-500">
      <ElaborazioneOperationMessage value={request.error_message} />
      {request.artifact_dir ? (
        <div className="mt-2">
          <div className="flex flex-wrap gap-3">
            <button
              className={getArtifactActionClassName(artifactBusy)}
              disabled={artifactBusy}
              onClick={() => void onDownloadArtifacts(request.id)}
              type="button"
            >
              {artifactBusy ? "Download artifact..." : "Scarica artifact"}
            </button>
            {previewLoading ? (
              <span className="text-[11px] text-gray-400">Caricamento preview...</span>
            ) : null}
            {previewUrl ? (
              <button
                className={getArtifactActionClassName()}
                onClick={() => void onOpenPreview(request)}
                type="button"
              >
                {request.status === "completed" ? "Preview PDF" : "Preview screenshot"}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
      {request.status === "completed" && request.document_id && (!request.artifact_dir || !previewUrl) ? (
        <div className="mt-2">
          <button
            className={getArtifactActionClassName(previewLoading)}
            disabled={previewLoading}
            onClick={() => void onOpenPreview(request)}
            type="button"
          >
            {previewLoading ? "Caricamento PDF..." : "Preview PDF"}
          </button>
        </div>
      ) : null}
    </td>
  );
}
