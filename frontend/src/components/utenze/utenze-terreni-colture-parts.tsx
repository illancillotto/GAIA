"use client";

import dynamic from "next/dynamic";

import {
  ModuleWorkspaceHero,
  ModuleWorkspaceMiniStat,
  ModuleWorkspaceNoticeCard,
} from "@/components/layout/module-workspace-hero";
import { DocumentIcon, GridIcon } from "@/components/ui/icons";
import type { RuoloSubjectLandCropsResponse } from "@/types/ruolo";
import type { GisFilters, GisMapOverlayLayer } from "@/types/gis";

const MapContainer = dynamic(
  /* v8 ignore next -- Next dynamic invokes the real loader in browser/runtime; unit tests mock this boundary. */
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

export function formatLandCropArea(value: number | null | undefined): string {
  if (value == null) return "-";
  return `${new Intl.NumberFormat("it-IT", { maximumFractionDigits: 2 }).format(value)} ha`;
}

export function formatLandCropEuro(value: number | null | undefined): string {
  if (value == null) return "-";
  return new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR", maximumFractionDigits: 2 }).format(value);
}

export function UtenzeTerreniColtureHero({ summary }: { summary: RuoloSubjectLandCropsResponse }) {
  const totals = summary.totals;
  const latestCrop = summary.colture[0];
  const mappingStat = totals.warning_count > 0
    ? { description: `${totals.warning_count} particelle da verificare`, tone: "warning" as const }
    : { description: "Collegamenti senza warning", tone: "default" as const };

  return (
    <ModuleWorkspaceHero
      compact
      badge={
        <>
          <GridIcon className="h-3.5 w-3.5" />
          Terreni
        </>
      }
      title={summary.anno_riferimento ? `Terreni e colture a ruolo ${summary.anno_riferimento}` : "Terreni e colture a ruolo"}
      description="Quadro sintetico derivato dal ruolo: particelle, superfici irrigate, colture e localizzazione catastale collegata al soggetto. Non sostituisce una visura di proprieta aggiornata."
      actions={
        <>
          <ModuleWorkspaceNoticeCard compact title="Superficie irrigata" description={formatLandCropArea(totals.sup_irrigata_ha)} tone="success" />
          <ModuleWorkspaceNoticeCard compact title="Importo a ruolo" description={formatLandCropEuro(totals.importo_totale_euro)} tone="warning" />
        </>
      }
    >
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <ModuleWorkspaceMiniStat compact eyebrow="Particelle" value={totals.particelle_count} description={`${totals.comuni_count} comuni e ${totals.distretti_count} distretti coinvolti.`} />
        <ModuleWorkspaceMiniStat compact eyebrow="Colture" value={totals.colture_count} description={latestCrop ? `Prevalente: ${latestCrop.coltura}` : "Coltura non indicata"} tone="success" />
        <ModuleWorkspaceMiniStat compact eyebrow="Ettari irrigati" value={formatLandCropArea(totals.sup_irrigata_ha)} description={`Catastale: ${formatLandCropArea(totals.sup_catastale_ha)}`} tone="success" />
        <ModuleWorkspaceMiniStat compact eyebrow="Mapping GIS" value={`${totals.mapped_count}/${totals.particelle_count}`} description={mappingStat.description} tone={mappingStat.tone} />
      </div>
    </ModuleWorkspaceHero>
  );
}

type YearPickerProps = {
  years: number[];
  activeYear: number | null;
  onSelectYear: (year: number) => void;
};

export function UtenzeTerreniColtureYearPicker({ years, activeYear, onSelectYear }: YearPickerProps) {
  return years.length > 1 ? (
    <div className="flex flex-wrap gap-2 rounded-2xl border border-[#e6ebe5] bg-white p-3 shadow-sm">
      {years.map((year) => (
        <button
          key={year}
          className={year === activeYear ? "rounded-xl bg-[#1D4E35] px-3 py-2 text-xs font-semibold text-white" : "rounded-xl bg-gray-100 px-3 py-2 text-xs font-semibold text-gray-700 transition hover:bg-gray-200"}
          type="button"
          onClick={() => onSelectYear(year)}
        >
          {year}
        </button>
      ))}
    </div>
  ) : null;
}

type MapPanelProps = {
  mapLoading: boolean;
  mapError: string | null;
  mapSummary: RuoloSubjectLandCropsResponse | null;
  overlayLayers: GisMapOverlayLayer[];
  filters: GisFilters;
  focusSignal: number;
  onOpenMap: () => void;
};

export function UtenzeTerreniColtureMapPanel({ mapLoading, mapError, mapSummary, overlayLayers, filters, focusSignal, onOpenMap }: MapPanelProps) {
  const featureCount = mapSummary?.geojson?.features.length ?? 0;

  return (
    <article className="rounded-[24px] border border-[#e6ebe5] bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-gray-900">Vista GIS terreni e colture</p>
          <p className="mt-1 text-xs text-gray-500">La mappa si apre gia con i dettagli presenti nel ruolo e colora le particelle per coltura.</p>
        </div>
        <button className="btn-primary" type="button" onClick={() => void onOpenMap()} disabled={mapLoading}>
          {mapLoading ? "Caricamento mappa..." : mapSummary ? "Ricarica mappa" : "Apri mappa terreni"}
        </button>
      </div>

      {mapError ? <p className="mt-3 text-sm text-red-600">{mapError}</p> : null}
      {mapSummary ? (
        <div className="mt-4 overflow-hidden rounded-[1.5rem] border border-slate-200 bg-slate-100">
          <div className="flex flex-wrap gap-2 border-b border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
            <span className="font-semibold text-slate-900">{featureCount} geometrie caricate</span>
            {mapSummary.geojson_limited ? <span className="text-amber-700">Layer limitato per performance.</span> : null}
            {overlayLayers.map((layer) => (
              <span key={layer.layer_key} className="rounded-full border border-slate-200 bg-white px-2.5 py-1 font-semibold" style={{ color: layer.color }}>
                {layer.name}
              </span>
            ))}
          </div>
          {featureCount > 0 ? (
            <div className="h-[430px]">
              <MapContainer
                token={null}
                onGeometryDrawn={() => undefined}
                onSelectionCleared={() => undefined}
                selectedIds={[]}
                filters={filters}
                mapLayers={{
                  showDistretti: true,
                  showDistrettiFill: false,
                  showParticelleFill: false,
                  showParticelleTiles: false,
                  highlightSelected: false,
                  showDeliveryPoints: false,
                }}
                overlayLayers={overlayLayers}
                focusGeojson={mapSummary.geojson}
                focusSignal={focusSignal}
                focusOptions={{ padding: 56, maxZoom: 13, duration: 450 }}
                drawSignal={0}
                clearSignal={0}
                basemap="osm"
                className="h-full min-h-[430px] rounded-none"
              />
            </div>
          ) : (
            <div className="flex min-h-[180px] items-center justify-center px-4 py-8 text-center text-sm text-slate-500">
              Nessuna geometria GIS disponibile per le particelle collegate. Verificare i match catastali.
            </div>
          )}
        </div>
      ) : (
        <div className="mt-4 rounded-2xl border border-dashed border-[#d9dfd6] bg-[#fbfcfa] px-4 py-5 text-sm text-gray-600">
          {mapLoading ? "Caricamento dettagli GIS presenti nel ruolo..." : "Mappa non caricata. Usa il pulsante per recuperare le geometrie collegate al ruolo."}
        </div>
      )}
    </article>
  );
}

type ParcelsTableProps = {
  particelle: RuoloSubjectLandCropsResponse["particelle"];
  particelleCount: number;
};

export function UtenzeTerreniColtureParcelsTable({ particelle, particelleCount }: ParcelsTableProps) {
  return (
    <article className="rounded-[24px] border border-[#e6ebe5] bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        <DocumentIcon className="h-4 w-4 text-[#1D4E35]" />
        <p className="text-sm font-semibold text-gray-900">Particelle a ruolo</p>
        <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs text-gray-600">
          prime {particelle.length} di {particelleCount}
        </span>
      </div>
      <div className="mt-4 overflow-x-auto">
        <table className="min-w-full text-left text-sm">
          <thead className="text-xs uppercase tracking-[0.14em] text-gray-400">
            <tr>
              <th className="px-3 py-2">Comune</th>
              <th className="px-3 py-2">Fg/Part</th>
              <th className="px-3 py-2">Coltura</th>
              <th className="px-3 py-2">Ha irrigati</th>
              <th className="px-3 py-2">GIS</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {particelle.slice(0, 12).map((particella) => (
              <tr key={particella.id}>
                <td className="px-3 py-2 text-gray-700">{particella.comune_nome}</td>
                <td className="px-3 py-2 font-medium text-gray-900">
                  {particella.foglio}/{particella.particella}{particella.subalterno ? `/${particella.subalterno}` : ""}
                </td>
                <td className="px-3 py-2 text-gray-700">{particella.coltura ?? "Non indicata"}</td>
                <td className="px-3 py-2 text-gray-700">{formatLandCropArea(particella.sup_irrigata_ha)}</td>
                <td className="px-3 py-2">
                  <span className={particella.has_warning ? "rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800" : "rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800"}>
                    {particella.is_mapped ? "Mappata" : "Da collegare"}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </article>
  );
}
