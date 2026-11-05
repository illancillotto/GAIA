import { useEffect, useState } from "react";

import { catastoGetDeliveryPointsImportJob, catastoGetDeliveryPointsImportConfig } from "@/lib/api/catasto";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr } from "@/lib/presentation";
import type { CatDeliveryPointsImportConfig, CatDeliveryPointsImportRunResponse } from "@/types/catasto";

function failedImportMessage(run: CatDeliveryPointsImportRunResponse): string {
  return run.error_message ?? "Errore import punti di consegna.";
}

export function importRunError(run: CatDeliveryPointsImportRunResponse): string | null {
  return run.status === "failed" ? failedImportMessage(run) : null;
}

export function isActiveImport(status: string | undefined): boolean {
  return status === "pending" || status === "running";
}

export function useDeliveryPointsConfig() {
  const [config, setConfig] = useState<CatDeliveryPointsImportConfig | null>(null);
  const [rootPath, setRootPath] = useState("");
  const [lastRun, setLastRun] = useState<CatDeliveryPointsImportRunResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [cacheRefreshing, setCacheRefreshing] = useState(false);
  const [cacheMessage, setCacheMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      const token = getStoredAccessToken();
      if (!token) {
        setError("Sessione non disponibile.");
        setLoading(false);
        return;
      }
      try {
        const response = await catastoGetDeliveryPointsImportConfig(token);
        setConfig(response);
        setRootPath(response.root_path ?? "");
        setError(null);
      } catch (loadError) {
        setError(errorMessageOr(loadError, "Errore caricamento configurazione."));
      } finally {
        setLoading(false);
      }
    }

    void load();
  }, []);

  useEffect(() => {
    if (!lastRun?.job_id || !isActiveImport(lastRun.status)) {
      return;
    }

    const token = getStoredAccessToken();
    if (!token) {
      setError("Sessione non disponibile.");
      setImporting(false);
      return;
    }

    setImporting(true);
    const timeout = window.setTimeout(() => {
      void catastoGetDeliveryPointsImportJob(token, lastRun.job_id!)
        .then((response) => {
          setLastRun(response);
          if (!isActiveImport(response.status)) {
            setError(importRunError(response));
            setImporting(false);
          }
        })
        .catch((pollError) => {
          setError(errorMessageOr(pollError, "Errore verifica stato import punti di consegna."));
          setImporting(false);
        });
    }, 3000);

    return () => window.clearTimeout(timeout);
  }, [lastRun]);

  return {
    config,
    setConfig,
    rootPath,
    setRootPath,
    lastRun,
    setLastRun,
    loading,
    saving,
    setSaving,
    importing,
    setImporting,
    cacheRefreshing,
    setCacheRefreshing,
    cacheMessage,
    setCacheMessage,
    error,
    setError,
  };
}

export type DeliveryPointsConfigState = ReturnType<typeof useDeliveryPointsConfig>;
