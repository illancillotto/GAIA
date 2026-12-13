import type { CatAnagraficaMatch, GeoJSONFeature } from "@/types/catasto";

export function formatCoordinate(value: number | null | undefined): string {
  if (!Number.isFinite(value)) return "—"; // Number.isFinite e false anche per null/undefined
  return value!.toLocaleString("it-IT", { minimumFractionDigits: 6, maximumFractionDigits: 6 });
}

type ParticellaGisDialogHeaderProps = {
  match: CatAnagraficaMatch;
  geojson: GeoJSONFeature | null;
  centroid: { lon: number; lat: number } | null;
  featureCollection: GeoJSON.FeatureCollection | null;
  onClose: () => void;
};

export function ParticellaGisDialogHeader({ match, geojson, centroid, featureCollection, onClose }: ParticellaGisDialogHeaderProps) {
  return (
    <div className="border-b border-gray-200 px-6 py-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#52715d]">GIS particella</p>
          <h2 className="mt-1 text-xl font-semibold text-gray-900">
            Fg.{match.foglio} Part.{match.particella}
            {match.subalterno ? ` Sub.${match.subalterno}` : ""}
          </h2>
          <p className="mt-1 text-sm text-gray-500">
            {match.comune ?? "Comune n/d"} · Distretto {match.num_distretto ?? "—"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <a
            className="btn-secondary"
            href={centroid ? `https://www.openstreetmap.org/?mlat=${centroid.lat}&mlon=${centroid.lon}#map=18/${centroid.lat}/${centroid.lon}` : "#"}
            target="_blank"
            rel="noreferrer"
            aria-disabled={!centroid}
            onClick={(event) => {
              if (!centroid) event.preventDefault();
            }}
          >
            Apri su OSM
          </a>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Chiudi
          </button>
        </div>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#d9e7dc] bg-[#f5faf5] px-4 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#52715d]">Latitudine</p>
          <p className="mt-1 text-sm font-medium text-gray-900">{formatCoordinate(centroid?.lat)}</p>
        </div>
        <div className="rounded-2xl border border-[#d9e7dc] bg-[#f5faf5] px-4 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#52715d]">Longitudine</p>
          <p className="mt-1 text-sm font-medium text-gray-900">{formatCoordinate(centroid?.lon)}</p>
        </div>
        <div className="rounded-2xl border border-gray-200 bg-gray-50 px-4 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-gray-500">Tipo geometria</p>
          <p className="mt-1 text-sm font-medium text-gray-900">
            {typeof geojson?.properties?.["geometry_type"] === "string" ? String(geojson.properties["geometry_type"]) : "—"}
          </p>
        </div>
        <div className="rounded-2xl border border-gray-200 bg-gray-50 px-4 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-gray-500">GeoJSON</p>
          <p className="mt-1 text-sm font-medium text-gray-900">{featureCollection ? "Disponibile" : "Assente"}</p>
        </div>
      </div>
    </div>
  );
}
