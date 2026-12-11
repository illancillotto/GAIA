import type { ParticellaPopupData } from "@/types/gis";

/** Tornando sulla scheda, le particelle si ricaricano solo se sono più vecchie di così. */
export const STALE_TILE_REFRESH_MS = 5 * 60 * 1000;

/**
 * Ricarica i tile solo se dall'ultimo caricamento è passato `intervalMs`.
 * Focus e visibilitychange arrivano insieme: la seconda chiamata viene ignorata.
 */
export function createStaleTileRefresher(
  refresh: () => void,
  intervalMs: number = STALE_TILE_REFRESH_MS,
  now: () => number = Date.now,
): () => void {
  let loadedAt = now();
  return () => {
    const current = now();
    if (current - loadedAt < intervalMs) return;
    loadedAt = current;
    refresh();
  };
}

/** Layer delle particelle che riceve i clic: solo lì il tile ha i dati della scheda. */
export const PARCEL_CLICK_LAYER = "particelle-hitbox";

function text(value: unknown): string | null {
  if (value == null) return null;
  const trimmed = String(value).trim();
  return trimmed.length > 0 ? trimmed : null;
}

function number(value: unknown): number | null {
  if (value == null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Scheda provvisoria costruita dal tile, in attesa dei dati completi. */
export type ParcelTilePreview = ParticellaPopupData & { is_preview: true };

/** Scheda provvisoria con i dati già presenti nel tile, mostrata mentre arriva quella completa. */
export function buildParcelTilePreview(id: string, properties: Record<string, unknown> | null | undefined): ParcelTilePreview {
  const props = properties ?? {};
  return {
    id,
    cfm: text(props.cfm),
    cod_comune_capacitas: number(props.cod_comune_capacitas),
    cod_comune_istat: number(props.cod_comune_istat),
    codice_catastale: text(props.codice_catastale),
    foglio: text(props.foglio),
    particella: text(props.particella),
    subalterno: text(props.subalterno),
    superficie_mq: number(props.superficie_mq),
    superficie_grafica_mq: number(props.superficie_grafica_mq),
    num_distretto: text(props.num_distretto),
    is_current: true,
    suppressed: false,
    missing_fields: [],
    n_anomalie_aperte: 0,
    ha_ruolo: props.ha_ruolo === true,
    ha_ruolo_inferito: props.ha_ruolo_inferito === true,
    anomalie_aperte: [],
    is_preview: true,
  };
}
