"use client";

import dynamic from "next/dynamic";

import type { CatDistrettoKpi } from "@/types/catasto";
import type { GisFilters, GisMapOverlayLayer } from "@/types/gis";

const MapContainer = dynamic(
  /* v8 ignore next -- Next dynamic invokes the real loader in browser/runtime, while unit tests mock it. */
  () => import("@/components/catasto/gis/MapContainer"),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full min-h-[420px] items-center justify-center rounded-[1.5rem] bg-slate-100 text-sm text-slate-500">
        Caricamento vista GIS...
      </div>
    ),
  },
);

function formatNumber(value: number): string {
  return new Intl.NumberFormat("it-IT").format(value);
}

function formatHaFromMq(value: string | number | null | undefined): string {
  const mq = typeof value === "number" ? value : Number(value ?? 0);
  return new Intl.NumberFormat("it-IT", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format((Number.isFinite(mq) ? mq : 0) / 10_000);
}

type DistrettoGisPreviewHeaderProps = {
  numDistretto: string;
  kpi: CatDistrettoKpi | null;
};

export function DistrettoGisPreviewHeader({ numDistretto, kpi }: DistrettoGisPreviewHeaderProps) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 bg-[linear-gradient(135deg,#f4fbf6_0%,#ffffff_70%)] px-5 py-4">
      <div>
        <p className="text-[0.68rem] font-semibold uppercase tracking-[0.2em] text-[#2d6b47]">Vista GIS read-only</p>
        <h3 className="mt-1 text-lg font-semibold text-slate-950">
          Particelle del distretto {numDistretto}
        </h3>
        <p className="mt-1 text-sm text-slate-500">
          La mappa mostra solo il perimetro e le particelle del distretto. Le particelle non sono cliccabili.
        </p>
      </div>
      <div className="flex flex-wrap gap-2 text-xs">
        <span className="rounded-full border border-emerald-100 bg-emerald-50 px-3 py-1 font-semibold text-emerald-800">
          {formatNumber(kpi?.totale_particelle ?? 0)} particelle
        </span>
        <span className="rounded-full border border-slate-200 bg-white px-3 py-1 font-semibold text-slate-700">
          {formatHaFromMq(kpi?.superficie_irrigabile_mq)} ha
        </span>
      </div>
    </div>
  );
}

type DistrettoGisPreviewMapProps = {
  numDistretto: string;
  filters: GisFilters;
  overlayLayers: GisMapOverlayLayer[];
  focusGeojson: GeoJSON.FeatureCollection | null;
  focusSignal: number;
};

export function DistrettoGisPreviewMap({
  numDistretto,
  filters,
  overlayLayers,
  focusGeojson,
  focusSignal,
}: DistrettoGisPreviewMapProps) {
  return (
    <div className="relative h-[430px] bg-slate-100">
      <MapContainer
        token={null}
        onGeometryDrawn={() => undefined}
        onSelectionCleared={() => undefined}
        selectedIds={[]}
        filters={filters}
        mapLayers={{
          showDistretti: true,
          showDistrettiFill: true,
          showParticelleFill: true,
          distretto: numDistretto,
          distrettiOpacity: 0.08,
          particelleOpacity: 0.96,
          particelleColorMode: "district_preview",
          showParticelleTiles: false,
          highlightSelected: false,
          showDeliveryPoints: false,
        }}
        overlayLayers={overlayLayers}
        focusGeojson={focusGeojson}
        focusSignal={focusSignal}
        focusOptions={{ padding: 56, maxZoom: 11.8, duration: 450 }}
        drawSignal={0}
        clearSignal={0}
        basemap="osm"
        className="h-full min-h-[430px] rounded-none"
      />
      <div className="pointer-events-none absolute bottom-4 left-4 rounded-2xl border border-white/80 bg-white/90 px-4 py-3 text-xs text-slate-600 shadow-lg backdrop-blur">
        <span className="font-semibold text-slate-900">Solo consultazione</span>
        <span className="mx-2 text-slate-300">|</span>
        zoom e pan attivi, selezione disabilitata
      </div>
    </div>
  );
}
