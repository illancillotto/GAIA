"use client";

import type { WikiRequestArtifact } from "@/types/api";

import {
  WikiArtifactDownloadButton,
  WikiModuleSnapshotSection,
  WikiSnapshotTechnicalDetails,
} from "./WikiRequestArtifactSections";
import { useWikiRequestArtifactSnapshot } from "./useWikiRequestArtifactSnapshot";

type Props = {
  artifacts: WikiRequestArtifact[];
  artifactsLoading: boolean;
  screenshotPreviewUrl: string | null;
  downloadingArtifactId: string | null;
  onDownloadArtifact: (artifact: WikiRequestArtifact) => void | Promise<void>;
};

export function WikiRequestArtifactsPanel({
  artifacts,
  artifactsLoading,
  screenshotPreviewUrl,
  downloadingArtifactId,
  onDownloadArtifact,
}: Props) {
  const snapshot = useWikiRequestArtifactSnapshot(artifacts);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gray-400">Snapshot del caso</p>
        <span className="rounded-full border border-gray-200 bg-gray-50 px-2 py-1 text-[11px] text-gray-600">
          {artifacts.length} artifact
        </span>
      </div>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.05fr)_minmax(20rem,0.95fr)]">
        <div className="rounded-2xl border border-gray-200 bg-[#fafaf7] p-3">
          {artifactsLoading ? (
            <p className="text-sm text-gray-500">Caricamento screenshot e snapshot...</p>
          ) : screenshotPreviewUrl ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-gray-900">Schermata catturata</p>
                  <p className="text-xs text-gray-500">Freeze frame della pagina nel momento in cui l’operatore ha aperto il caso.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <a
                    href={screenshotPreviewUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-full border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-700"
                  >
                    Apri immagine
                  </a>
                  {snapshot.screenshotArtifact ? (
                    <WikiArtifactDownloadButton
                      artifact={snapshot.screenshotArtifact}
                      label="Scarica screenshot"
                      className="rounded-full border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 disabled:opacity-50"
                      downloadingArtifactId={downloadingArtifactId}
                      onDownloadArtifact={onDownloadArtifact}
                    />
                  ) : null}
                </div>
              </div>
              <a href={screenshotPreviewUrl} target="_blank" rel="noreferrer">
                <img
                  src={screenshotPreviewUrl}
                  alt="Screenshot del caso al momento della richiesta"
                  className="max-h-[26rem] w-full rounded-xl border border-gray-200 object-contain"
                />
              </a>
            </div>
          ) : (
            <p className="text-sm text-gray-500">Nessuno screenshot salvato per questa richiesta.</p>
          )}
        </div>
        <div className="space-y-4">
          <WikiModuleSnapshotSection
            moduleSnapshot={snapshot.moduleSnapshot}
            moduleSnapshotActiveTabs={snapshot.moduleSnapshotActiveTabs}
            moduleSnapshotEntity={snapshot.moduleSnapshotEntity}
            moduleSnapshotFilters={snapshot.moduleSnapshotFilters}
            uiSnapshotArtifact={snapshot.uiSnapshotArtifact}
            downloadingArtifactId={downloadingArtifactId}
            onDownloadArtifact={onDownloadArtifact}
          />

          <WikiSnapshotTechnicalDetails
            screenshotMetaArtifact={snapshot.screenshotMetaArtifact}
            uiSnapshotArtifact={snapshot.uiSnapshotArtifact}
          />
        </div>
      </div>
    </div>
  );
}
