"use client";

import { useCallback, useEffect, useState } from "react";

import { ProtectedPage } from "@/components/app/protected-page";
import { AnprErrorSubjectsPanel, AnprRunHistoryPanel, AnprWorkspaceHero } from "@/components/elaborazioni/anpr-workspace-sections";
import { getElaborazioneAnprSummary } from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import type { ElaborazioneAnprSummary } from "@/types/api";

export function ElaborazioniAnprWorkspace({ embedded = false }: { embedded?: boolean }) {
  const [summary, setSummary] = useState<ElaborazioneAnprSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expandedRuns, setExpandedRuns] = useState<Record<string, boolean>>({});

  const loadSummary = useCallback(async () => {
    const token = getStoredAccessToken();
    if (!token) return;

    try {
      const response = await getElaborazioneAnprSummary(token);
      setSummary(response);
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Errore caricamento monitor ANPR");
    }
  }, []);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  const content = (
    <>
      <AnprWorkspaceHero embedded={embedded} error={error} summary={summary} />

      <AnprRunHistoryPanel summary={summary} expandedRuns={expandedRuns} setExpandedRuns={setExpandedRuns} />

      <AnprErrorSubjectsPanel summary={summary} embedded={embedded} />
    </>
  );

  if (embedded) {
    return <div className="space-y-6">{content}</div>;
  }

  return (
    <ProtectedPage
      title="GAIA Elaborazioni · ANPR"
      description="Monitor dedicato ai batch ANPR schedulati sui soggetti a ruolo."
      breadcrumb="Elaborazioni / ANPR"
      requiredModule="catasto"
    >
      <div className="space-y-6">{content}</div>
    </ProtectedPage>
  );
}
