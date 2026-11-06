"use client";

import { useEffect, useMemo, useState } from "react";

import { catastoGetParticellaGeojson } from "@/lib/api/catasto";
import { errorMessageOr } from "@/lib/presentation";
import { createRiordinoGisLink, updateRiordinoGisLink } from "@/lib/riordino-api";
import type { CatAnagraficaMatch, GeoJSONFeature } from "@/types/catasto";
import type { GisMapOverlayLayer } from "@/types/gis";
import type { RiordinoParcelLink } from "@/types/riordino";

function extractLonLat(feature: GeoJSONFeature | null): { lon: number; lat: number } | null {
  const centroid = feature?.properties?.["centroid"];
  if (!centroid || typeof centroid !== "object" || !("coordinates" in centroid)) return null;
  const coords = (centroid as { coordinates?: unknown }).coordinates;
  if (!Array.isArray(coords) || coords.length < 2) return null;
  const lon = Number(coords[0]);
  const lat = Number(coords[1]);
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null;
  return { lon, lat };
}

function buildParcelMatch(parcel: RiordinoParcelLink): CatAnagraficaMatch {
  return {
    particella_id: parcel.cat_particella_id!, // only parcels with a loaded geometry (hence an id) can be selected
    unit_id: null,
    comune_id: null,
    comune: parcel.cat_particella_nome_comune,
    cod_comune_capacitas: null,
    codice_catastale: null,
    foglio: parcel.foglio,
    particella: parcel.particella,
    subalterno: parcel.subalterno,
    num_distretto: parcel.cat_particella_num_distretto,
    nome_distretto: null,
    superficie_mq: null,
    superficie_grafica_mq: null,
    utenza_latest: null,
    cert_com: null,
    cert_pvc: null,
    cert_fra: null,
    cert_ccs: null,
    stato_ruolo: null,
    stato_cnc: null,
    intestatari: [],
    anomalie_count: 0,
    anomalie_top: [],
    note: null,
  };
}

function buildFeatureCollection(entries: Array<{ parcel: RiordinoParcelLink; geojson: GeoJSONFeature }>): GeoJSON.FeatureCollection | null {
  const features = entries
    .filter((entry) => entry.geojson.geometry)
    .map((entry) => ({
      type: "Feature" as const,
      geometry: entry.geojson.geometry as GeoJSON.Geometry,
      properties: {
        ...(entry.geojson.properties ?? {}),
        id: entry.parcel.cat_particella_id,
        riordino_parcel_id: entry.parcel.id,
      },
    }));

  return features.length > 0 ? { type: "FeatureCollection", features } : null;
}

export function useRiordinoGisLinkForm() {
  const [layerName, setLayerName] = useState("");
  const [featureId, setFeatureId] = useState("");
  const [geometryRef, setGeometryRef] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [syncStatusById, setSyncStatusById] = useState<Record<string, string>>({});

  return {
    layerName,
    setLayerName,
    featureId,
    setFeatureId,
    geometryRef,
    setGeometryRef,
    notes,
    setNotes,
    busy,
    setBusy,
    error,
    setError,
    syncStatusById,
    setSyncStatusById,
  };
}

export function useRiordinoParcelGeojson(token: string, parcels: RiordinoParcelLink[]) {
  const [parcelGeojson, setParcelGeojson] = useState<Record<string, GeoJSONFeature>>({});
  const [parcelGeojsonError, setParcelGeojsonError] = useState<string | null>(null);
  const [selectedParcel, setSelectedParcel] = useState<RiordinoParcelLink | null>(null);

  const resolvedParcels = useMemo(
    () => parcels.filter((parcel): parcel is RiordinoParcelLink & { cat_particella_id: string } => Boolean(parcel.cat_particella_id && parcel.cat_particella_has_geometry)),
    [parcels],
  );

  useEffect(() => {
    let cancelled = false;
    async function loadParcelGeojson(): Promise<void> {
      if (resolvedParcels.length === 0) {
        setParcelGeojson({});
        setParcelGeojsonError(null);
        return;
      }

      setParcelGeojsonError(null);
      const entries = await Promise.all(
        resolvedParcels.map(async (parcel) => {
          try {
            const geojson = await catastoGetParticellaGeojson(token, parcel.cat_particella_id);
            return [parcel.cat_particella_id, geojson] as const;
          } catch {
            return null;
          }
        }),
      );
      if (cancelled) return;
      const next = Object.fromEntries(entries.filter((entry): entry is readonly [string, GeoJSONFeature] => entry !== null));
      setParcelGeojson(next);
      if (Object.keys(next).length < resolvedParcels.length) {
        setParcelGeojsonError("Alcune particelle risolte non hanno una geometria GIS caricabile.");
      }
    }

    void loadParcelGeojson();
    return () => {
      cancelled = true;
    };
  }, [resolvedParcels, token]);

  return {
    parcelGeojson,
    parcelGeojsonError,
    selectedParcel,
    setSelectedParcel,
    resolvedParcels,
  };
}

type ResolvedParcels = ReturnType<typeof useRiordinoParcelGeojson>["resolvedParcels"];

export function useRiordinoParcelMap(
  resolvedParcels: ResolvedParcels,
  parcelGeojson: Record<string, GeoJSONFeature>,
  selectedParcel: RiordinoParcelLink | null,
) {
  const mappedEntries = useMemo(
    () =>
      resolvedParcels.flatMap((parcel) => {
        const geojson = parcelGeojson[parcel.cat_particella_id];
        return geojson ? [{ parcel, geojson }] : [];
      }),
    [parcelGeojson, resolvedParcels],
  );
  const featureCollection = useMemo(() => buildFeatureCollection(mappedEntries), [mappedEntries]);
  const overlayLayers = useMemo<GisMapOverlayLayer[]>(
    () =>
      featureCollection
        ? [
            {
              layer_key: "riordino-lotto-particelle",
              name: "Particelle lotto riordino",
              color: "#D97706",
              outlineColor: "#92400E",
              opacity: 0.5,
              showFill: true,
              visible: true,
              geojson: featureCollection,
            },
          ]
        : [],
    [featureCollection],
  );
  const selectedIds = useMemo(() => resolvedParcels.map((parcel) => parcel.cat_particella_id), [resolvedParcels]);
  const selectedParcelMatch = selectedParcel ? buildParcelMatch(selectedParcel) : null;
  const selectedParcelGeojson = selectedParcel?.cat_particella_id ? parcelGeojson[selectedParcel.cat_particella_id] ?? null : null;
  const selectedParcelCentroid = extractLonLat(selectedParcelGeojson);

  return {
    mappedEntries,
    featureCollection,
    overlayLayers,
    selectedIds,
    selectedParcelMatch,
    selectedParcelGeojson,
    selectedParcelCentroid,
  };
}

type RiordinoGisLinkFormState = ReturnType<typeof useRiordinoGisLinkForm>;

export function createRiordinoGisActions(
  form: RiordinoGisLinkFormState,
  token: string,
  practiceId: string,
  onUpdated: () => Promise<void>,
) {
  async function runGisAction(request: () => Promise<unknown>, fallback: string) {
    form.setBusy(true);
    form.setError(null);
    try {
      await request();
      await onUpdated();
    } catch (currentError) {
      form.setError(errorMessageOr(currentError, fallback));
    } finally {
      form.setBusy(false);
    }
  }

  function handleCreate() {
    return runGisAction(async () => {
      await createRiordinoGisLink(token, practiceId, {
        layer_name: form.layerName,
        feature_id: form.featureId || null,
        geometry_ref: form.geometryRef || null,
        notes: form.notes || null,
      });
      form.setLayerName("");
      form.setFeatureId("");
      form.setGeometryRef("");
      form.setNotes("");
    }, "Impossibile creare il link GIS");
  }

  function handleSyncUpdate(linkId: string) {
    const payload = { sync_status: form.syncStatusById[linkId] || "manual" };
    return runGisAction(() => updateRiordinoGisLink(token, practiceId, linkId, payload), "Impossibile aggiornare il link GIS");
  }

  return {
    handleCreate,
    handleSyncUpdate,
  };
}
