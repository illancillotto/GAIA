"use client";

import { useId, useState, type ReactNode } from "react";

type Props = {
  title: string;
  location: string;
  badgeClass: string;
  badgeLabel: string;
  anomalies: number;
  onClose: () => void;
  /** Dati provvisori dal tile: il resto della scheda è in arrivo. */
  loading?: boolean;
  children: ReactNode;
};

function ParcelPopupBody({ loading, children }: { loading?: boolean; children: ReactNode }) {
  if (!loading) return children;
  return (
    <p role="status" className="mt-3 flex items-center gap-2 text-xs text-slate-500">
      <span className="material-symbols-outlined animate-spin text-base" aria-hidden="true">progress_activity</span>
      Caricamento della scheda...
    </p>
  );
}

export default function ParcelPopupPanel({ title, location, badgeClass, badgeLabel, anomalies, onClose, loading, children }: Props) {
  const [expanded, setExpanded] = useState(false);
  const bodyId = useId();
  return (
    <div data-gis-parcel-panel data-expanded={expanded} className="pointer-events-none absolute inset-x-3 inset-y-3 z-30 flex flex-col justify-end sm:inset-x-auto sm:bottom-4 sm:right-16 sm:w-[420px] sm:justify-start">
      <div
        data-parcel-card
        className="pointer-events-auto max-h-full overflow-y-auto rounded-2xl border border-white/70 bg-white/[0.88] p-4 shadow-2xl ring-1 ring-black/5 backdrop-blur-xl"
        onClick={(event) => event.stopPropagation()}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div data-parcel-heading className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="truncate text-sm font-bold text-slate-900">{title}</p>
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${badgeClass}`}>
                {badgeLabel}
              </span>
              {anomalies > 0 ? (
                <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-semibold text-red-700">
                  {anomalies} anomalie
                </span>
              ) : null}
            </div>
            <p className="mt-1 text-xs text-slate-500">{location}</p>
          </div>
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onClose();
            }}
            className="rounded-full border border-slate-200 bg-white/80 p-1.5 text-slate-500 shadow-sm transition hover:bg-white hover:text-slate-700"
            aria-label="Chiudi dettaglio particella GIS"
          >
            <span className="material-symbols-outlined text-[16px]">close</span>
          </button>
        </div>
        <div id={bodyId} data-parcel-body><ParcelPopupBody loading={loading}>{children}</ParcelPopupBody></div>
        <button type="button" data-parcel-toggle className="hidden" aria-expanded={expanded} aria-controls={bodyId} onClick={() => setExpanded(!expanded)}>
          {expanded ? "Riduci scheda" : "Mostra tutti i dati"}
          <span className="material-symbols-outlined text-base" aria-hidden="true">{expanded ? "expand_more" : "expand_less"}</span>
        </button>
      </div>
    </div>
  );
}
