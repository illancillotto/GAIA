"use client";

import dynamic from "next/dynamic";
import type { Dispatch, SetStateAction } from "react";

import { ParticellaGisDialog } from "@/components/catasto/gis/ParticellaGisDialog";
import { EmptyState } from "@/components/ui/empty-state";
import { GridIcon } from "@/components/ui/icons";
import { RiordinoGisLinkListItem, RiordinoGisParcelListItem } from "@/components/riordino/gis/gis-list-items";
import {
  createRiordinoGisActions,
  useRiordinoGisLinkForm,
  useRiordinoParcelGeojson,
  useRiordinoParcelMap,
} from "@/components/riordino/gis/use-gis-panel";
import type { GeoJSONFeature } from "@/types/catasto";
import type { RiordinoGisLink, RiordinoParcelLink } from "@/types/riordino";

const MapContainer = dynamic(() => import("@/components/catasto/gis/MapContainer"), {
  ssr: false,
  loading: () => (
    <div className="flex h-[420px] items-center justify-center rounded-2xl bg-gray-100 text-sm text-gray-500">
      Caricamento GIS...
    </div>
  ),
});

type RiordinoGisPanelProps = {
  token: string;
  practiceId: string;
  links: RiordinoGisLink[];
  parcels: RiordinoParcelLink[];
  onUpdated: () => Promise<void>;
};

type RiordinoParcelMap = ReturnType<typeof useRiordinoParcelMap>;

type RiordinoGisParcelsCardProps = {
  token: string;
  parcels: RiordinoParcelLink[];
  parcelGeojson: Record<string, GeoJSONFeature>;
  parcelGeojsonError: string | null;
  setSelectedParcel: Dispatch<SetStateAction<RiordinoParcelLink | null>>;
  mappedEntries: RiordinoParcelMap["mappedEntries"];
  featureCollection: RiordinoParcelMap["featureCollection"];
  overlayLayers: RiordinoParcelMap["overlayLayers"];
  selectedIds: RiordinoParcelMap["selectedIds"];
};

function RiordinoGisParcelsCard({
  token,
  parcels,
  parcelGeojson,
  parcelGeojsonError,
  setSelectedParcel,
  mappedEntries,
  featureCollection,
  overlayLayers,
  selectedIds,
}: RiordinoGisParcelsCardProps) {
  return (
    <article className="panel-card">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="section-title">Particelle del lotto su GIS</p>
          <p className="mt-1 text-sm text-gray-500">
            Visualizzazione operativa delle particelle Riordino risolte sul Catasto corrente.
          </p>
        </div>
        <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">
          {mappedEntries.length}/{parcels.length} con geometria
        </span>
      </div>
      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(320px,0.65fr)]">
        <div className="min-h-[420px] overflow-hidden rounded-2xl border border-gray-200 bg-[#101b17]">
          {featureCollection ? (
            <MapContainer
              token={token}
              onGeometryDrawn={() => undefined}
              onSelectionCleared={() => undefined}
              selectedIds={selectedIds}
              filters={{}}
              mapLayers={{
                showDistretti: true,
                showDistrettiFill: false,
                showParticelleFill: false,
                particelleOpacity: 0.2,
                highlightSelected: true,
              }}
              overlayLayers={overlayLayers}
              focusGeojson={featureCollection}
              focusSignal={mappedEntries.length}
              focusOptions={{ maxZoom: 17, padding: 42, duration: 0 }}
              drawSignal={0}
              clearSignal={0}
              basemap="satellite"
              className="h-[420px] rounded-2xl border-0"
            />
          ) : (
            <div className="flex h-[420px] items-center justify-center px-6 text-center text-sm text-gray-300">
              Nessuna geometria disponibile. Aggiungi particelle collegate al Catasto corrente o verifica i riferimenti foglio/particella.
            </div>
          )}
        </div>
        <div className="max-h-[420px] overflow-auto rounded-2xl border border-gray-100 bg-gray-50 p-3">
          {parcels.length === 0 ? (
            <EmptyState icon={GridIcon} title="Nessuna particella" description="Le particelle collegate alla pratica compariranno qui." />
          ) : (
            <div className="space-y-2">
              {parcels.map((parcel) => (
                <RiordinoGisParcelListItem
                  key={parcel.id}
                  parcel={parcel}
                  parcelGeojson={parcelGeojson}
                  onOpen={() => setSelectedParcel(parcel)}
                />
              ))}
            </div>
          )}
        </div>
      </div>
      {parcelGeojsonError ? <p className="mt-3 text-sm text-amber-700">{parcelGeojsonError}</p> : null}
    </article>
  );
}

type RiordinoGisLinksSectionProps = {
  links: RiordinoGisLink[];
  syncStatusById: Record<string, string>;
  setSyncStatusById: Dispatch<SetStateAction<Record<string, string>>>;
  busy: boolean;
  handleSyncUpdate: (linkId: string) => Promise<void>;
  layerName: string;
  setLayerName: Dispatch<SetStateAction<string>>;
  featureId: string;
  setFeatureId: Dispatch<SetStateAction<string>>;
  geometryRef: string;
  setGeometryRef: Dispatch<SetStateAction<string>>;
  notes: string;
  setNotes: Dispatch<SetStateAction<string>>;
  error: string | null;
  handleCreate: () => Promise<void>;
};

function RiordinoGisLinksSection({
  links,
  syncStatusById,
  setSyncStatusById,
  busy,
  handleSyncUpdate,
  layerName,
  setLayerName,
  featureId,
  setFeatureId,
  geometryRef,
  setGeometryRef,
  notes,
  setNotes,
  error,
  handleCreate,
}: RiordinoGisLinksSectionProps) {
  return (
    <div className="grid gap-4 xl:grid-cols-[1.4fr_0.9fr]">
    <article className="panel-card">
      <p className="section-title">GIS links</p>
      <div className="mt-4 space-y-3">
        {links.length === 0 ? (
          <EmptyState icon={GridIcon} title="Nessun link GIS" description="I riferimenti GIS manuali compariranno qui." />
        ) : (
          links.map((link) => (
            <RiordinoGisLinkListItem
              key={link.id}
              link={link}
              syncStatus={syncStatusById[link.id]}
              busy={busy}
              onSyncStatusChange={(value) => setSyncStatusById((current) => ({ ...current, [link.id]: value }))}
              onSyncUpdate={() => void handleSyncUpdate(link.id)}
            />
          ))
        )}
      </div>
    </article>

    <article className="panel-card">
      <p className="section-title">Nuovo link GIS</p>
      <div className="mt-4 grid gap-3">
        <input className="form-control" placeholder="Layer name" value={layerName} onChange={(event) => setLayerName(event.target.value)} />
        <input className="form-control" placeholder="Feature ID" value={featureId} onChange={(event) => setFeatureId(event.target.value)} />
        <input className="form-control" placeholder="Geometry ref" value={geometryRef} onChange={(event) => setGeometryRef(event.target.value)} />
        <textarea className="form-control min-h-24" placeholder="Note" value={notes} onChange={(event) => setNotes(event.target.value)} />
        <button className="btn-primary" disabled={busy || !layerName.trim()} onClick={() => void handleCreate()} type="button">
          Crea link GIS
        </button>
        {error ? <p className="text-sm text-red-600">{error}</p> : null}
      </div>
    </article>
    </div>
  );
}

export function RiordinoGisPanel({ token, practiceId, links, parcels, onUpdated }: RiordinoGisPanelProps) {
  const form = useRiordinoGisLinkForm();
  const geo = useRiordinoParcelGeojson(token, parcels);
  const map = useRiordinoParcelMap(geo.resolvedParcels, geo.parcelGeojson, geo.selectedParcel);
  const actions = createRiordinoGisActions(form, token, practiceId, onUpdated);

  return (
    <div className="space-y-4">
      <RiordinoGisParcelsCard
        token={token}
        parcels={parcels}
        parcelGeojson={geo.parcelGeojson}
        parcelGeojsonError={geo.parcelGeojsonError}
        setSelectedParcel={geo.setSelectedParcel}
        mappedEntries={map.mappedEntries}
        featureCollection={map.featureCollection}
        overlayLayers={map.overlayLayers}
        selectedIds={map.selectedIds}
      />

      <RiordinoGisLinksSection
        links={links}
        syncStatusById={form.syncStatusById}
        setSyncStatusById={form.setSyncStatusById}
        busy={form.busy}
        handleSyncUpdate={actions.handleSyncUpdate}
        layerName={form.layerName}
        setLayerName={form.setLayerName}
        featureId={form.featureId}
        setFeatureId={form.setFeatureId}
        geometryRef={form.geometryRef}
        setGeometryRef={form.setGeometryRef}
        notes={form.notes}
        setNotes={form.setNotes}
        error={form.error}
        handleCreate={actions.handleCreate}
      />

      <ParticellaGisDialog
        open={map.selectedParcelMatch !== null}
        match={map.selectedParcelMatch}
        geojson={map.selectedParcelGeojson}
        centroid={map.selectedParcelCentroid}
        onClose={() => geo.setSelectedParcel(null)}
      />
    </div>
  );
}
