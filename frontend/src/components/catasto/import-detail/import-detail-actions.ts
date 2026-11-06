import { catastoCreateDistrettiExcelGisLayer, catastoExportDistrettiExcelBatch } from "@/lib/api/catasto";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr } from "@/lib/presentation";

import type { ImportDetailState } from "./use-import-detail";

export function createImportDetailActions(state: ImportDetailState, batchId: string) {
  const {
    batch,
    setError,
    setActionBusy,
  } = state;

  async function exportBatchExcel(scope: "all" | "matched" | "without_match" | "unresolved"): Promise<void> {
    const token = getStoredAccessToken();
    if (!token) {
      setError("Sessione non disponibile. Accedi di nuovo.");
      return;
    }
    setActionBusy("export");
    try {
      const blob = await catastoExportDistrettiExcelBatch(token, batchId, scope);
      const url = URL.createObjectURL(blob);
      const anchor = window.document.createElement("a");
      anchor.href = url;
      anchor.download = `${batch?.filename?.replace(/\.(xlsx|xls)$/i, "") ?? "distretti"}_${scope}.xlsx`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setError(errorMessageOr(e, "Export Excel fallito"));
    } finally {
      setActionBusy(null);
    }
  }

  async function openBatchInGis(): Promise<void> {
    const token = getStoredAccessToken();
    if (!token) {
      setError("Sessione non disponibile. Accedi di nuovo.");
      return;
    }
    setActionBusy("gis");
    try {
      const saved = await catastoCreateDistrettiExcelGisLayer(token, batchId);
      window.location.href = `/catasto/gis?selection=${encodeURIComponent(saved.id)}`;
    } catch (e) {
      setError(errorMessageOr(e, "Creazione layer GIS fallita"));
      setActionBusy(null);
    }
  }

  return {
    exportBatchExcel,
    openBatchInGis,
  };
}

export type ImportDetailActions = ReturnType<typeof createImportDetailActions>;
