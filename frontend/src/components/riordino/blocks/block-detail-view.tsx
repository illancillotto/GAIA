"use client";

import { useEffect, useState } from "react";

import { ParticellaGisDialog } from "@/components/catasto/gis/ParticellaGisDialog";
import {
  RiordinoBlockAuditPanel,
  RiordinoBlockCoordinatorPanel,
  RiordinoBlockHeader,
  RiordinoBlockParcelsPanel,
  RiordinoBlockWizardPanel,
  type RiordinoBlockHeaderAction,
  type RiordinoBlockParcelHandlers,
  type RiordinoBlockReviewStatus,
} from "@/components/riordino/blocks/block-detail-panels";
import { catastoGetParticellaGeojson } from "@/lib/api/catasto";
import { errorMessageOr } from "@/lib/presentation";
import {
  completeRiordinoBlockSisterVisura,
  createRiordinoBlockPhase2Practice,
  exportRiordinoBlockSummary,
  getRiordinoBlock,
  getRiordinoBlockCoordinatorSummary,
  getRiordinoBlockWizard,
  requestRiordinoBlockSisterVisura,
  reviewRiordinoBlockParcel,
  syncRiordinoBlockSisterVisura,
  syncRiordinoBlockSisterVisure,
} from "@/lib/riordino-api";
import type { CatAnagraficaMatch, GeoJSONFeature } from "@/types/catasto";
import type {
  RiordinoBlockCoordinatorSummary,
  RiordinoBlockDetail,
  RiordinoBlockParcelSnapshot,
  RiordinoBlockWizard,
} from "@/types/riordino";

function extractLonLat(feature: GeoJSONFeature | null): { lon: number; lat: number } | null {
  const properties = feature?.properties ?? {};
  const lon = properties["centroid_lon"];
  const lat = properties["centroid_lat"];
  if (typeof lon === "number" && typeof lat === "number") return { lon, lat };
  return null;
}

function buildGisMatch(snapshot: RiordinoBlockParcelSnapshot): CatAnagraficaMatch | null {
  if (!snapshot.cat_particella_id || !snapshot.foglio || !snapshot.particella) return null;
  return {
    particella_id: snapshot.cat_particella_id,
    unit_id: null,
    comune_id: null,
    comune: snapshot.codice_catastale,
    cod_comune_capacitas: null,
    codice_catastale: snapshot.codice_catastale,
    foglio: snapshot.foglio,
    particella: snapshot.particella,
    subalterno: null,
    num_distretto: null,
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
    note: snapshot.cat_particella_match_reason,
  };
}

export function RiordinoBlockDetailView({ token, blockId }: { token: string; blockId: string }) {
  const [block, setBlock] = useState<RiordinoBlockDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedMatch, setSelectedMatch] = useState<CatAnagraficaMatch | null>(null);
  const [selectedGeojson, setSelectedGeojson] = useState<GeoJSONFeature | null>(null);
  const [wizard, setWizard] = useState<RiordinoBlockWizard | null>(null);
  const [coordinatorSummary, setCoordinatorSummary] = useState<RiordinoBlockCoordinatorSummary | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [gisError, setGisError] = useState<string | null>(null);

  useEffect(() => {
    void loadData();
  }, [blockId, token]);

  async function loadData(): Promise<void> {
    try {
      const [blockResponse, wizardResponse, summaryResponse] = await Promise.all([
        getRiordinoBlock(token, blockId),
        getRiordinoBlockWizard(token, blockId),
        getRiordinoBlockCoordinatorSummary(token, blockId).catch(() => null),
      ]);
      setBlock(blockResponse);
      setWizard(wizardResponse);
      setCoordinatorSummary(summaryResponse);
      setLoadError(null);
    } catch (error) {
      setLoadError(errorMessageOr(error, "Errore nel caricamento blocco"));
    }
  }

  async function openGis(snapshot: RiordinoBlockParcelSnapshot): Promise<void> {
    const match = buildGisMatch(snapshot);
    if (!match) return;
    try {
      const geojson = await catastoGetParticellaGeojson(token, match.particella_id);
      setSelectedMatch(match);
      setSelectedGeojson(geojson);
      setGisError(null);
    } catch (error) {
      setGisError(errorMessageOr(error, "Geometria GIS non caricabile"));
    }
  }

  async function runAction(actionKey: string, fallbackError: string, action: () => Promise<string | null>): Promise<void> {
    setActionBusy(actionKey);
    try {
      const message = await action();
      setActionError(null);
      setActionMessage(message);
    } catch (error) {
      setActionError(errorMessageOr(error, fallbackError));
    } finally {
      setActionBusy(null);
    }
  }

  async function runSnapshotAction(actionKey: string, action: () => Promise<void>): Promise<void> {
    await runAction(actionKey, "Operazione non riuscita", async () => {
      await action();
      await loadData();
      return null;
    });
  }

  async function reviewSnapshot(snapshot: RiordinoBlockParcelSnapshot, status: RiordinoBlockReviewStatus): Promise<void> {
    const defaultNote =
      status === "aligned" ? "Confronto AdE/Capacitas allineato" : status === "resolved" ? "Disallineamento risolto" : "Disallineamento da verificare";
    await runSnapshotAction(`review-${snapshot.id}-${status}`, async () => {
      await reviewRiordinoBlockParcel(token, blockId, snapshot.id, { status, notes: defaultNote });
    });
  }

  async function exportSummary(): Promise<void> {
    await runAction("export-summary", "Export blocco non riuscito", async () => {
      const blob = await exportRiordinoBlockSummary(token, blockId);
      const url = window.URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      // Invariante: "Esporta CSV" e renderizzato solo dopo il caricamento del blocco, quindi block e non-null.
      anchor.download = `${block!.code.toLowerCase()}-particelle.csv`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.URL.revokeObjectURL(url);
      return "Export CSV generato.";
    });
  }

  async function createPhase2Practice(): Promise<void> {
    const ownerRaw = window.prompt("ID owner pratica Fase 2", String(block?.coordinator_user_id ?? ""));
    if (!ownerRaw) return;
    const ownerUserId = Number.parseInt(ownerRaw, 10);
    if (!Number.isFinite(ownerUserId)) {
      setActionError("ID owner non valido.");
      return;
    }
    const title = window.prompt("Titolo pratica Fase 2", `Fase 2 - ${block?.code ?? "blocco"}`);
    await runAction("phase2-practice", "Creazione pratica Fase 2 non riuscita", async () => {
      const practice = await createRiordinoBlockPhase2Practice(token, blockId, {
        owner_user_id: ownerUserId,
        title: title || null,
      });
      await loadData();
      return `Pratica Fase 2 creata: ${practice.code}`;
    });
  }

  async function requestVisura(snapshot: RiordinoBlockParcelSnapshot): Promise<void> {
    await runSnapshotAction(`request-visura-${snapshot.id}`, async () => {
      await requestRiordinoBlockSisterVisura(token, blockId, snapshot.id, {
        notes: "Richiesta da workspace blocco riordino",
      });
    });
  }

  async function syncVisura(snapshot: RiordinoBlockParcelSnapshot): Promise<void> {
    await runSnapshotAction(`sync-visura-${snapshot.id}`, async () => {
      await syncRiordinoBlockSisterVisura(token, blockId, snapshot.id);
    });
  }

  async function syncBlockVisure(): Promise<void> {
    await runAction("sync-block-visure", "Sync SISTER blocco non riuscita", async () => {
      const result = await syncRiordinoBlockSisterVisure(token, blockId);
      await loadData();
      return `Sync SISTER: ${result.downloaded_count} scaricate, ${result.failed_count} fallite, ${result.requested_count} in corso, ${result.skipped_count} saltate.`;
    });
  }

  async function completeVisura(snapshot: RiordinoBlockParcelSnapshot): Promise<void> {
    const documentRef = window.prompt("Riferimento documento visura scaricata", snapshot.sister_visura_document_ref ?? "");
    if (!documentRef) return;
    await runSnapshotAction(`complete-visura-${snapshot.id}`, async () => {
      await completeRiordinoBlockSisterVisura(token, blockId, snapshot.id, { status: "downloaded", document_ref: documentRef });
    });
  }

  async function failVisura(snapshot: RiordinoBlockParcelSnapshot): Promise<void> {
    const errorMessage = window.prompt("Motivo fallimento visura Sister", snapshot.sister_visura_error ?? "Errore SISTER");
    if (!errorMessage) return;
    await runSnapshotAction(`fail-visura-${snapshot.id}`, async () => {
      await completeRiordinoBlockSisterVisura(token, blockId, snapshot.id, { status: "failed", error_message: errorMessage });
    });
  }

  if (loadError) {
    return <p className="rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">{loadError}</p>;
  }

  if (!block) {
    return <p className="text-sm text-gray-500">Caricamento blocco...</p>;
  }

  const operators = block.assignments.filter((assignment) => assignment.assignment_role === "operator" && assignment.is_active);
  const headerActions: RiordinoBlockHeaderAction[] = [
    { key: "export-summary", className: "btn-secondary disabled:opacity-50", label: "Esporta CSV", busyLabel: "Export...", run: exportSummary },
    { key: "sync-block-visure", className: "btn-secondary disabled:opacity-50", label: "Sync SISTER blocco", busyLabel: "Sync SISTER...", run: syncBlockVisure },
    { key: "phase2-practice", className: "btn-primary disabled:opacity-50", label: "Crea Fase 2", busyLabel: "Creo pratica...", run: createPhase2Practice },
  ];
  const parcelHandlers: RiordinoBlockParcelHandlers = {
    onOpenGis: openGis,
    onReview: reviewSnapshot,
    onRequestVisura: requestVisura,
    onSyncVisura: syncVisura,
    onCompleteVisura: completeVisura,
    onFailVisura: failVisura,
  };

  return (
    <div className="page-stack">
      <RiordinoBlockHeader block={block} operatorCount={operators.length} actionBusy={actionBusy} actions={headerActions} />
      <RiordinoBlockCoordinatorPanel summary={coordinatorSummary} />
      <RiordinoBlockWizardPanel wizard={wizard} actionError={actionError} actionMessage={actionMessage} />
      <RiordinoBlockParcelsPanel snapshots={block.parcel_snapshots} gisError={gisError} actionBusy={actionBusy} handlers={parcelHandlers} />
      <RiordinoBlockAuditPanel events={block.events} />

      <ParticellaGisDialog
        open={Boolean(selectedMatch)}
        match={selectedMatch}
        geojson={selectedGeojson}
        centroid={extractLonLat(selectedGeojson)}
        onClose={() => {
          setSelectedMatch(null);
          setSelectedGeojson(null);
        }}
      />
    </div>
  );
}
