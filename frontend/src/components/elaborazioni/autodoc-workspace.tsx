"use client";

import { useCallback, useEffect, useState } from "react";

import { ProtectedPage } from "@/components/app/protected-page";
import { AutodocActionsPanel, AutodocWorkspaceHero } from "@/components/elaborazioni/autodoc-workspace-sections";
import { ElaborazioneWorkspaceModal } from "@/components/elaborazioni/workspace-modal";
import { getVehicleAutodocSyncStatus, queueVehicleAutodocSync, type VehicleAutodocSyncJob } from "@/features/operazioni/api/client";
import { errorMessageOr } from "@/lib/presentation";

export function ElaborazioniAutodocWorkspace({ embedded = false }: { embedded?: boolean }) {
  const [job, setJob] = useState<VehicleAutodocSyncJob | null>(null);
  const [busy, setBusy] = useState<"full" | "cached" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isVehiclesModalOpen, setIsVehiclesModalOpen] = useState(false);

  const loadStatus = useCallback(async (): Promise<void> => {
    try {
      const response = await getVehicleAutodocSyncStatus();
      setJob(response);
      setError(null);
    } catch (loadError) {
      setError(errorMessageOr(loadError, "Errore caricamento stato AUTODOC"));
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    if (!job || !["queued", "running"].includes(job.status)) return;
    const intervalId = window.setInterval(() => void loadStatus(), 5000);
    return () => window.clearInterval(intervalId);
  }, [job, loadStatus]);

  async function handleQueueAutodocSync(mode: "full" | "cached"): Promise<void> {
    setBusy(mode);
    try {
      const response = await queueVehicleAutodocSync({
        only_with_autodoc_url: true,
        force_refresh: mode === "full",
      });
      setJob(response.job);
      setError(null);
      await loadStatus();
    } catch (queueError) {
      setError(errorMessageOr(queueError, "Errore avvio sync AUTODOC"));
    } finally {
      setBusy(null);
    }
  }

  const content = (
    <>
      <AutodocWorkspaceHero embedded={embedded} error={error} job={job} />

      <AutodocActionsPanel job={job} busy={busy} onQueue={handleQueueAutodocSync} onOpenVehicles={() => setIsVehiclesModalOpen(true)} />
      <ElaborazioneWorkspaceModal
        description="Apre il modulo Operazioni per consultare mezzi, schede e sync puntuali AUTODOC."
        href="/operazioni/mezzi"
        onClose={() => setIsVehiclesModalOpen(false)}
        open={isVehiclesModalOpen}
        title="Parco mezzi"
      />
    </>
  );

  if (embedded) {
    return content;
  }

  return (
    <ProtectedPage
      title="GAIA Elaborazioni"
      description="Workspace dedicato alla sync massiva AUTODOC dei mezzi con link già censito."
      breadcrumb="Elaborazioni"
      requiredModule="catasto"
    >
      {content}
    </ProtectedPage>
  );
}
