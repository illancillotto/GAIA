"use client";

import { useEffect, useRef, useState } from "react";

import { mountGpsTrackMap, type GpsTrackPoint } from "@/components/operazioni/gps-track-map";
import { GpsTrackViewerDetails, type GpsBounds, type GpsSummary } from "@/components/operazioni/gps-track-viewer-details";

type OperazioniGpsTrackViewerDialogProps = {
  open: boolean;
  title: string;
  points: GpsTrackPoint[];
  bounds: GpsBounds | null;
  summary: GpsSummary | null;
  viewerMode: string | null;
  usesRawPayload: boolean;
  onClose: () => void;
};

export function OperazioniGpsTrackViewerDialog({
  open,
  title,
  points,
  bounds,
  summary,
  viewerMode,
  usesRawPayload,
  onClose,
}: OperazioniGpsTrackViewerDialogProps) {
  const mapRef = useRef<HTMLDivElement | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);

  useEffect(function synchronizeGpsTrackMap() {
    if (!open || !mapRef.current || points.length === 0) {
      return;
    }
    return mountGpsTrackMap(mapRef.current, points, setMapError);
  }, [open, points]);

  if (!open) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-[125] flex items-center justify-center bg-black/55 p-4" role="dialog" aria-modal="true">
      <div className="flex h-[88vh] w-full max-w-6xl flex-col overflow-hidden rounded-[28px] border border-[#d9dfd6] bg-white shadow-2xl">
        <div className="flex items-center justify-between gap-4 border-b border-[#edf1eb] px-6 py-4">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#667267]">Viewer GPS</p>
            <p className="mt-1 truncate text-sm font-semibold text-gray-900">{title}</p>
          </div>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Chiudi
          </button>
        </div>

        <div className="grid min-h-0 flex-1 gap-0 lg:grid-cols-[minmax(0,1.8fr)_22rem]">
          <div className="min-h-0 border-b border-[#edf1eb] bg-[radial-gradient(circle_at_top,_rgba(212,229,219,0.6),_transparent_52%),linear-gradient(180deg,_#f7faf7,_#eef4ef)] p-4 lg:border-b-0 lg:border-r">
            <div className="relative flex h-full min-h-[24rem] items-center justify-center overflow-hidden rounded-[24px] border border-[#d9dfd6] bg-white shadow-[inset_0_1px_0_rgba(255,255,255,0.6)]">
              {points.length >= 1 ? (
                <div ref={mapRef} className="h-full min-h-[24rem] w-full" />
              ) : (
                <div className="max-w-md px-6 text-center">
                  <p className="text-sm font-semibold text-gray-900">Traccia non disponibile</p>
                  <p className="mt-2 text-sm text-gray-500">
                    Il provider non ha restituito abbastanza coordinate per aprire la mappa dell&apos;attività.
                  </p>
                </div>
              )}
              {mapError ? (
                <p className="absolute inset-x-4 top-4 rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700 shadow" role="alert">
                  {mapError}
                </p>
              ) : null}
            </div>
          </div>

          <GpsTrackViewerDetails
            points={points}
            bounds={bounds}
            summary={summary}
            viewerMode={viewerMode}
            usesRawPayload={usesRawPayload}
          />
        </div>
      </div>
    </div>
  );
}
