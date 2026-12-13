"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import { ProtectedPage } from "@/components/app/protected-page";
import { AdeAlignmentHero, AdeReportPanel, AdeRunPanel } from "@/components/elaborazioni/ade-alignment-panels";
import { ElaborazioneNoticeCard, ElaborazionePanelHeader } from "@/components/elaborazioni/module-chrome";
import { GridIcon, SearchIcon } from "@/components/ui/icons";
import {
  catastoGetDashboardAdeAlignment,
  catastoGetDashboardSummary,
  catastoGetDistrettoGeojson,
  catastoGisApplyAdeAlignment,
  catastoGisGetAdeAlignmentReport,
  catastoGisGetAdeWfsRunStatus,
  catastoGisGetLatestAdeWfsRunStatus,
  catastoGisMarkAdeWfsRunFailed,
  catastoGisPreviewAdeAlignmentApply,
  catastoGisSyncAdeWfsBboxAsync,
  catastoListDistretti,
} from "@/lib/api/catasto";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr } from "@/lib/presentation";
import type { CatDashboardSummary, CatDistretto } from "@/types/catasto";
import type {
  AdeAlignmentApplyPreviewResponse,
  AdeAlignmentApplyResponse,
  AdeAlignmentReportResponse,
  AdeWfsRunStatusResponse,
} from "@/types/gis";

const POLL_INTERVAL_MS = 2500;
const ADE_APPLY_CATEGORIES = ["nuove_in_ade", "geometrie_variate"] as const;
const SURFACE_LINKS = [
  {
    href: "/catasto/gis",
    className: "rounded-2xl border border-[#dfe7dc] bg-[#fafcf9] p-5 transition hover:border-[#1D4E35] hover:shadow-sm",
    icon: GridIcon,
    title: "Apri GIS",
    description: "Consulta stato aggiornamento sistema, distretti e differenze cartografiche senza eseguire operazioni runtime.",
  },
  {
    href: "/catasto",
    className: "rounded-2xl border border-[#dfe7dc] bg-white p-5 transition hover:border-[#1D4E35] hover:shadow-sm",
    icon: SearchIcon,
    title: "Apri dashboard Catasto",
    description: "Verifica alert, contatori differenze e stato complessivo dell'allineamento AdE nel dominio Catasto.",
  },
] as const;

type AdeBboxForm = {
  minLon: string;
  minLat: string;
  maxLon: string;
  maxLat: string;
};

function geometryToBbox(geometry: GeoJSON.GeometryCollection): AdeBboxForm | null {
  const stack: unknown[] = [];
  let minLon = Number.POSITIVE_INFINITY;
  let minLat = Number.POSITIVE_INFINITY;
  let maxLon = Number.NEGATIVE_INFINITY;
  let maxLat = Number.NEGATIVE_INFINITY;
  let hasCoordinates = false;
  for (const item of geometry.geometries) {
    stack.push("coordinates" in item ? item.coordinates : []);
  }

  while (stack.length > 0) {
    const value = stack.pop();
    if (!Array.isArray(value)) continue;
    if (value.length >= 2 && typeof value[0] === "number" && typeof value[1] === "number") {
      const lon = value[0];
      const lat = value[1];
      minLon = Math.min(minLon, lon);
      minLat = Math.min(minLat, lat);
      maxLon = Math.max(maxLon, lon);
      maxLat = Math.max(maxLat, lat);
      hasCoordinates = true;
      continue;
    }
    for (let index = 0; index < value.length; index += 1) {
      stack.push(value[index]);
    }
  }

  if (!hasCoordinates) return null;
  return {
    minLon: minLon.toFixed(6),
    minLat: minLat.toFixed(6),
    maxLon: maxLon.toFixed(6),
    maxLat: maxLat.toFixed(6),
  };
}

function featureCollectionToBbox(collection: GeoJSON.FeatureCollection): AdeBboxForm | null {
  const geometries = collection.features.map((feature) => feature.geometry).filter(Boolean) as GeoJSON.Geometry[];
  if (geometries.length === 0) return null;
  return geometryToBbox({ type: "GeometryCollection", geometries });
}

function useAdeWorkspaceData() {
  const [dashboard, setDashboard] = useState<CatDashboardSummary | null>(null);
  const [distretti, setDistretti] = useState<CatDistretto[]>([]);
  const [runStatus, setRunStatus] = useState<AdeWfsRunStatusResponse | null>(null);
  const [report, setReport] = useState<AdeAlignmentReportResponse | null>(null);
  const [preview, setPreview] = useState<AdeAlignmentApplyPreviewResponse | null>(null);
  const [applyResult, setApplyResult] = useState<AdeAlignmentApplyResponse | null>(null);
  const [confirmText, setConfirmText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const loadWorkspace = useCallback(async () => {
    const token = getStoredAccessToken();
    if (!token) return;

    try {
      const [dashboardResult, distrettiResult] = await Promise.all([
        catastoGetDashboardSummary(token),
        catastoListDistretti(token),
      ]);
      setDashboard(dashboardResult);
      setDistretti(distrettiResult);
      void catastoGetDashboardAdeAlignment(token)
        .then((adeAlignment) => {
          setDashboard((current) => (current ? { ...current, ade_alignment: adeAlignment } : current));
        })
        .catch(() => {
          // Keep the lightweight placeholder if the dedicated request fails.
        });

      try {
        const latestRun = await catastoGisGetLatestAdeWfsRunStatus(token);
        setRunStatus(latestRun);
        if (latestRun.status === "completed") {
          const latestReport = await catastoGisGetAdeAlignmentReport(token, latestRun.run_id, { geometryThresholdM: 1 });
          setReport(latestReport);
        }
      } catch {
        setRunStatus(null);
        setReport(null);
      }

      setError(null);
    } catch (loadError) {
      setError(errorMessageOr(loadError, "Errore caricamento workspace AdE"));
    }
  }, []);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  return {
    dashboard,
    distretti,
    runStatus,
    setRunStatus,
    report,
    setReport,
    preview,
    setPreview,
    applyResult,
    setApplyResult,
    confirmText,
    setConfirmText,
    busy,
    setBusy,
    error,
    setError,
    message,
    setMessage,
    loadWorkspace,
  };
}

type AdeWorkspaceData = ReturnType<typeof useAdeWorkspaceData>;

function useAdeRunPolling({
  runStatus,
  setRunStatus,
  setReport,
  setBusy,
  setMessage,
  setError,
}: Pick<AdeWorkspaceData, "runStatus" | "setRunStatus" | "setReport" | "setBusy" | "setMessage" | "setError">) {
  useEffect(() => {
    const token = getStoredAccessToken();
    if (!token || !runStatus || !["queued", "processing"].includes(runStatus.status)) {
      return;
    }
    const timeout = window.setTimeout(() => {
      void catastoGisGetAdeWfsRunStatus(token, runStatus.run_id)
        .then(async (status) => {
          setRunStatus(status);
          if (status.status === "completed") {
            const nextReport = await catastoGisGetAdeAlignmentReport(token, status.run_id, { geometryThresholdM: 1 });
            setReport(nextReport);
            setBusy(false);
            setMessage(`Run AdE completato: ${status.features.toLocaleString("it-IT")} particelle scaricate.`);
          } else if (status.status === "failed") {
            setBusy(false);
            setError(status.error || "Run AdE fallito.");
          }
        })
        .catch((pollError) => {
          setBusy(false);
          setError(errorMessageOr(pollError, "Errore polling run AdE"));
        });
    }, POLL_INTERVAL_MS);

    return () => window.clearTimeout(timeout);
  }, [runStatus, setRunStatus, setReport, setBusy, setMessage, setError]);
}

function createAdeRunStartActions(
  {
    setRunStatus,
    setReport,
    setPreview,
    setApplyResult,
    setConfirmText,
    setBusy,
    setError,
    setMessage,
  }: AdeWorkspaceData,
  activeDistretti: CatDistretto[],
) {
  async function handleStartComprensorioRun(): Promise<void> {
    const token = getStoredAccessToken();
    if (!token) return;
    if (activeDistretti.length === 0) {
      setError("Nessun distretto attivo disponibile per il comprensorio.");
      return;
    }

    setBusy(true);
    setError(null);
    setMessage("Calcolo bbox comprensorio e accodamento run AdE...");
    setPreview(null);
    setApplyResult(null);
    setConfirmText("");
    try {
      const features = await Promise.all(
        activeDistretti.map((distretto) => catastoGetDistrettoGeojson(token, distretto.id)),
      );
      const bbox = featureCollectionToBbox({
        type: "FeatureCollection",
        features: features as GeoJSON.Feature[],
      });
      if (!bbox) throw new Error("BBox comprensorio non disponibile.");

      const response = await catastoGisSyncAdeWfsBboxAsync(token, {
        min_lon: Number(bbox.minLon),
        min_lat: Number(bbox.minLat),
        max_lon: Number(bbox.maxLon),
        max_lat: Number(bbox.maxLat),
        max_tile_km2: 4,
        max_tiles: 400,
        count: 1000,
        max_pages_per_tile: 20,
      });
      setRunStatus({
        run_id: response.run_id,
        status: response.status,
        progress_phase: response.progress_phase,
        progress_message: response.progress_message,
        requested_bbox: response.requested_bbox,
        tiles: response.tiles,
        tiles_completed: response.tiles_completed,
        progress_percent: response.progress_percent,
        features: response.features,
        upserted: response.upserted,
        with_geometry: response.with_geometry,
        error: null,
        started_at: new Date().toISOString(),
        completed_at: null,
      });
      setReport(null);
      setMessage(`Run AdE accodato: ${response.tiles.toLocaleString("it-IT")} tile stimati.`);
    } catch (runError) {
      setBusy(false);
      setError(errorMessageOr(runError, "Impossibile avviare il run AdE"));
    }
  }

  return {
    handleStartComprensorioRun,
  };
}

function createAdeBusyActions(
  {
    runStatus,
    setRunStatus,
    report,
    setReport,
    preview,
    setPreview,
    setApplyResult,
    setConfirmText,
    setBusy,
    setError,
    setMessage,
  }: AdeWorkspaceData,
  isRunActive: boolean,
) {
  async function runBusyAction(action: () => Promise<void>, errorFallback: string): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (actionError) {
      setError(errorMessageOr(actionError, errorFallback));
    } finally {
      setBusy(false);
    }
  }

  async function handlePreviewApply(): Promise<void> {
    const token = getStoredAccessToken();
    if (!token || !report) return;

    await runBusyAction(async () => {
      const nextPreview = await catastoGisPreviewAdeAlignmentApply(token, report.run_id, {
        categories: [...ADE_APPLY_CATEGORIES],
        geometry_threshold_m: report.geometry_threshold_m,
      });
      setPreview(nextPreview);
      setApplyResult(null);
      setConfirmText("");
      setMessage("Preview applicazione calcolata.");
    }, "Errore preview applicazione");
  }

  async function handleApply(): Promise<void> {
    const token = getStoredAccessToken();
    if (!token || !report || !preview) return;

    await runBusyAction(async () => {
      const result = await catastoGisApplyAdeAlignment(token, report.run_id, {
        categories: [...ADE_APPLY_CATEGORIES],
        geometry_threshold_m: report.geometry_threshold_m,
        confirm: true,
        allow_suppress_missing: false,
      });
      setApplyResult(result);
      setPreview(null);
      setConfirmText("");
      const nextReport = await catastoGisGetAdeAlignmentReport(token, report.run_id, { geometryThresholdM: report.geometry_threshold_m });
      setReport(nextReport);
      setMessage("Apply AdE completato.");
    }, "Errore apply AdE");
  }

  async function handleMarkRunFailed(): Promise<void> {
    const token = getStoredAccessToken();
    if (!token || !runStatus || !isRunActive) return;

    await runBusyAction(async () => {
      const nextStatus = await catastoGisMarkAdeWfsRunFailed(token, runStatus.run_id);
      setRunStatus(nextStatus);
      setMessage("Run AdE marcato come fallito.");
    }, "Errore interruzione run AdE");
  }

  return {
    handlePreviewApply,
    handleApply,
    handleMarkRunFailed,
  };
}

export function ElaborazioniAdeAlignmentWorkspace({ embedded = false }: { embedded?: boolean }) {
  const workspace = useAdeWorkspaceData();
  useAdeRunPolling(workspace);

  const activeDistretti = useMemo(
    () => workspace.distretti.filter((distretto) => distretto.attivo && distretto.num_distretto !== "FD"),
    [workspace.distretti],
  );
  const isRunActive = workspace.runStatus !== null && ["queued", "processing"].includes(workspace.runStatus.status);
  const runStartActions = createAdeRunStartActions(workspace, activeDistretti);
  const busyActions = createAdeBusyActions(workspace, isRunActive);

  const content = (
    <div className={embedded ? "space-y-6" : "page-stack"}>
        <AdeAlignmentHero
          embedded={embedded}
          busy={workspace.busy}
          loadWorkspace={workspace.loadWorkspace}
          runStatus={workspace.runStatus}
          report={workspace.report}
        />

        {workspace.error ? <ElaborazioneNoticeCard title="Errore workspace" description={workspace.error} tone="danger" /> : null}
        {workspace.message ? <ElaborazioneNoticeCard title="Stato run" description={workspace.message} tone="success" /> : null}

        <AdeRunPanel
          busy={workspace.busy}
          isRunActive={isRunActive}
          dashboard={workspace.dashboard}
          activeDistretti={activeDistretti}
          runStatus={workspace.runStatus}
          handleStartComprensorioRun={runStartActions.handleStartComprensorioRun}
          handleMarkRunFailed={busyActions.handleMarkRunFailed}
        />

        <AdeReportPanel
          busy={workspace.busy}
          report={workspace.report}
          preview={workspace.preview}
          applyResult={workspace.applyResult}
          confirmText={workspace.confirmText}
          setConfirmText={workspace.setConfirmText}
          handlePreviewApply={busyActions.handlePreviewApply}
          handleApply={busyActions.handleApply}
        />

        <section className="rounded-3xl border border-[#edf1eb] bg-white shadow-[0_18px_50px_rgba(15,23,42,0.08)]">
          <ElaborazionePanelHeader
            badge="Superfici"
            title="Dove leggere il risultato"
            description="Il GIS resta la superficie di lettura geografica del sistema aggiornato; questa console governa il ciclo operativo del run AdE."
          />
          <div className="grid gap-4 px-6 py-6 md:grid-cols-2">
            {SURFACE_LINKS.map((link) => (
              <Link className={link.className} href={link.href} key={link.href}>
                <div className="flex items-center gap-3">
                  <link.icon className="h-5 w-5 text-[#1D4E35]" />
                  <p className="text-sm font-semibold text-gray-900">{link.title}</p>
                </div>
                <p className="mt-2 text-sm text-gray-600">{link.description}</p>
              </Link>
            ))}
          </div>
        </section>
    </div>
  );

  if (embedded) {
    return content;
  }

  return (
    <ProtectedPage
      title="Allineamento AdE"
      description="Console operativa del run Agenzia Entrate: avvio comprensorio, monitoraggio asincrono, preview differenze e apply controllato."
      requiredRoles={["admin", "super_admin"]}
    >
      {content}
    </ProtectedPage>
  );
}
