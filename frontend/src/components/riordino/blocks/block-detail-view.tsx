"use client";

import { ParticellaGisDialog } from "@/components/catasto/gis/ParticellaGisDialog";
import {
  RiordinoBlockAuditPanel,
  RiordinoBlockCoordinatorPanel,
  RiordinoBlockHeader,
  RiordinoBlockParcelsPanel,
  RiordinoBlockWizardPanel,
  type RiordinoBlockParcelHandlers,
} from "@/components/riordino/blocks/block-detail-panels";
import {
  createRiordinoBlockDetailActions,
  createRiordinoBlockParcelActions,
  useRiordinoBlockDetailState,
} from "@/components/riordino/blocks/use-block-detail";
import type { GeoJSONFeature } from "@/types/catasto";

function extractLonLat(feature: GeoJSONFeature | null): { lon: number; lat: number } | null {
  const properties = feature?.properties ?? {};
  const lon = properties["centroid_lon"];
  const lat = properties["centroid_lat"];
  if (typeof lon === "number" && typeof lat === "number") return { lon, lat };
  return null;
}

export function RiordinoBlockDetailView({ token, blockId }: { token: string; blockId: string }) {
  const detail = useRiordinoBlockDetailState(token, blockId);
  const blockActions = createRiordinoBlockDetailActions(detail, token, blockId);
  const parcelActions = createRiordinoBlockParcelActions(detail, blockActions, token, blockId);

  if (detail.loadError) {
    return <p className="rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">{detail.loadError}</p>;
  }

  if (!detail.block) {
    return <p className="text-sm text-gray-500">Caricamento blocco...</p>;
  }

  const operators = detail.block.assignments.filter((assignment) => assignment.assignment_role === "operator" && assignment.is_active);
  const parcelHandlers: RiordinoBlockParcelHandlers = {
    onOpenGis: parcelActions.openGis,
    onReview: parcelActions.reviewSnapshot,
    onRequestVisura: parcelActions.requestVisura,
    onSyncVisura: parcelActions.syncVisura,
    onCompleteVisura: parcelActions.completeVisura,
    onFailVisura: parcelActions.failVisura,
  };

  return (
    <div className="page-stack">
      <RiordinoBlockHeader block={detail.block} operatorCount={operators.length} actionBusy={detail.actionBusy} actions={blockActions.headerActions} />
      <RiordinoBlockCoordinatorPanel summary={detail.coordinatorSummary} />
      <RiordinoBlockWizardPanel wizard={detail.wizard} actionError={detail.actionError} actionMessage={detail.actionMessage} />
      <RiordinoBlockParcelsPanel snapshots={detail.block.parcel_snapshots} gisError={detail.gisError} actionBusy={detail.actionBusy} handlers={parcelHandlers} />
      <RiordinoBlockAuditPanel events={detail.block.events} />

      <ParticellaGisDialog
        open={Boolean(detail.selectedMatch)}
        match={detail.selectedMatch}
        geojson={detail.selectedGeojson}
        centroid={extractLonLat(detail.selectedGeojson)}
        onClose={() => {
          detail.setSelectedMatch(null);
          detail.setSelectedGeojson(null);
        }}
      />
    </div>
  );
}
