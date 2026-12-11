import { useCallback, useState } from "react";

import { catastoGisGetAdeAlignmentReport } from "@/lib/api/catasto";
import type { AdeAlignmentReportResponse } from "@/types/gis";

/** Report differenze AdE: il calcolo è pesante, quindi parte solo quando serve. */
export function useAdeReport(token: string | null) {
  const [report, setReport] = useState<AdeAlignmentReportResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchReport = useCallback(async (sessionToken: string, runId: string): Promise<AdeAlignmentReportResponse> => {
    const loaded = await catastoGisGetAdeAlignmentReport(sessionToken, runId, { geometryThresholdM: 1 });
    setReport(loaded);
    return loaded;
  }, []);

  const loadReport = useCallback(async (runId: string): Promise<void> => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      await fetchReport(token, runId);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Caricamento report AdE fallito.");
    } finally {
      setLoading(false);
    }
  }, [fetchReport, token]);

  return { report, loading, error, loadReport, fetchReport };
}
