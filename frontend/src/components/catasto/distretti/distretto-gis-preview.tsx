"use client";

import { useMemo } from "react";

import {
  DistrettoGisPreviewHeader,
  DistrettoGisPreviewMap,
} from "@/components/catasto/distretti/distretto-gis-preview-sections";
import { useDistrettoGisGeojson } from "@/components/catasto/distretti/use-distretto-gis-geojson";
import type { CatDistretto, CatDistrettoKpi } from "@/types/catasto";
import type { GisFilters, GisMapOverlayLayer } from "@/types/gis";

type DistrettoGisPreviewProps = {
  distretto: CatDistretto;
  kpi: CatDistrettoKpi | null;
};

export function DistrettoGisPreview({ distretto, kpi }: DistrettoGisPreviewProps) {
  const geo = useDistrettoGisGeojson(distretto);

  const filters = useMemo<GisFilters>(
    () => ({
      num_distretto: distretto.num_distretto,
    }),
    [distretto.num_distretto],
  );
  const districtOverlayLayers = useMemo<GisMapOverlayLayer[]>(
    () => {
      const layers: GisMapOverlayLayer[] = [];
      if (geo.particellePreviewGeojson) {
        layers.push({
          layer_key: `distretto-${distretto.id}-particelle-preview`,
          name: `Particelle distretto ${distretto.num_distretto}`,
          color: "#F97316",
          outlineColor: "#C2410C",
          opacity: 0.85,
          // Thin, muted outline: at the fitted zoom parcels are a few px wide and a
          // stronger border would swallow the fill, reading as unfilled polygons.
          outlineOpacity: 0.45,
          outlineWidth: 0.3,
          visible: true,
          showFill: true,
          showCentroids: false,
          pulse: false,
          geojson: geo.particellePreviewGeojson,
        });
      }
      if (geo.districtGeojson) {
        layers.push({
          layer_key: `distretto-${distretto.id}`,
          name: `Distretto ${distretto.num_distretto}`,
          color: "#FED7AA",
          outlineColor: "#7C2D12",
          opacity: 0.9,
          outlineWidth: 2.2,
          visible: true,
          showFill: false,
          showCentroids: false,
          pulse: false,
          geojson: geo.districtGeojson,
        });
      }
      return layers;
    },
    [geo.districtGeojson, distretto.id, distretto.num_distretto, geo.particellePreviewGeojson],
  );

  return (
    <section className="overflow-hidden rounded-[1.75rem] border border-[#cfe8d8] bg-white shadow-[0_16px_45px_rgba(15,23,42,0.12)]">
      <DistrettoGisPreviewHeader numDistretto={distretto.num_distretto} kpi={kpi} />

      <DistrettoGisPreviewMap
        numDistretto={distretto.num_distretto}
        filters={filters}
        overlayLayers={districtOverlayLayers}
        focusGeojson={geo.focusGeojson}
        focusSignal={geo.focusSignal}
      />

      {geo.error ? (
        <div className="border-t border-amber-100 bg-amber-50 px-5 py-3 text-sm text-amber-800">
          {geo.error}. La mappa resta disponibile, ma potrebbe aprirsi sul perimetro generale.
        </div>
      ) : null}
    </section>
  );
}
