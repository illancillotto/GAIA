import {
  catastoImportDeliveryPointsFromConfig,
  catastoRefreshDeliveryPointsGisCache,
  catastoUpdateDeliveryPointsImportConfig,
} from "@/lib/api/catasto";
import { getStoredAccessToken } from "@/lib/auth";
import { storeGisTileRevision } from "@/lib/catasto-gis-cache";
import { errorMessageOr } from "@/lib/presentation";

import { type DeliveryPointsConfigState, importRunError, isActiveImport } from "./use-delivery-points-config";

export function createDeliveryPointsConfigActions(state: DeliveryPointsConfigState) {
  async function handleSave() {
    const token = getStoredAccessToken();
    if (!token) {
      state.setError("Sessione non disponibile.");
      return;
    }
    try {
      state.setSaving(true);
      const response = await catastoUpdateDeliveryPointsImportConfig(token, {
        root_path: state.rootPath.trim() || null,
      });
      state.setConfig(response);
      state.setRootPath(response.root_path ?? "");
      state.setError(null);
    } catch (saveError) {
      state.setError(errorMessageOr(saveError, "Errore salvataggio configurazione."));
    } finally {
      state.setSaving(false);
    }
  }

  async function handleImport() {
    const token = getStoredAccessToken();
    if (!token) {
      state.setError("Sessione non disponibile.");
      return;
    }
    let keepImporting = false;
    try {
      state.setImporting(true);
      const response = await catastoImportDeliveryPointsFromConfig(token);
      keepImporting = isActiveImport(response.status);
      state.setLastRun(response);
      state.setError(importRunError(response));
    } catch (runError) {
      state.setError(errorMessageOr(runError, "Errore import punti di consegna."));
    } finally {
      state.setImporting(keepImporting);
    }
  }

  async function handleRefreshGisCache() {
    const token = getStoredAccessToken();
    if (!token) {
      state.setError("Sessione non disponibile.");
      return;
    }
    try {
      state.setCacheRefreshing(true);
      const response = await catastoRefreshDeliveryPointsGisCache(token);
      storeGisTileRevision(response.tile_revision);
      state.setCacheMessage(
        response.restart_error
          ? `${response.message} ${response.restart_error} Revisione: ${response.tile_revision}.`
          : `${response.message} Revisione: ${response.tile_revision}.`,
      );
      state.setError(null);
    } catch (refreshError) {
      state.setCacheMessage(null);
      state.setError(errorMessageOr(refreshError, "Errore aggiornamento cache GIS."));
    } finally {
      state.setCacheRefreshing(false);
    }
  }

  return {
    handleSave,
    handleImport,
    handleRefreshGisCache,
  };
}
