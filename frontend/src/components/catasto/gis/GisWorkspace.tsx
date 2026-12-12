"use client";

import { useEffect, useRef, type ReactNode } from "react";
import type { GisBasemap } from "@/types/gis";
import styles from "./gis-workspace.module.css";

// Mappa e Satellite hanno icona ed etichetta; Google Earth, se configurato, solo icona.
const LABELLED = { shape: "px-2.5 sm:px-3", text: "hidden sm:inline" };
const ICON_ONLY = { shape: "w-8 justify-center", text: "hidden" };
const BASEMAP_OPTIONS: Array<{ id: GisBasemap; label: string; title: string; icon: string; look: typeof LABELLED; requiresGoogleKey?: boolean }> = [
  { id: "osm", label: "Mappa", title: "Sfondo mappa stradale", icon: "map", look: LABELLED },
  { id: "satellite", label: "Satellite", title: "Sfondo satellitare", icon: "satellite_alt", look: LABELLED },
  { id: "google_satellite", label: "Google Earth", title: "Sfondo satellitare Google Earth", icon: "public", look: ICON_ONLY, requiresGoogleKey: true },
];

export function GisBasemapControl({ basemap, onBasemapChange, googleTilesConfigured }: {
  basemap: GisBasemap;
  onBasemapChange: (basemap: GisBasemap) => void;
  googleTilesConfigured: boolean;
}) {
  return (
    <div data-gis-basemap role="group" aria-label="Sfondo mappa" className="inline-flex h-9 shrink-0 items-center gap-0.5 rounded-full bg-slate-100 p-0.5 ring-1 ring-slate-200">
      {BASEMAP_OPTIONS.filter((option) => !option.requiresGoogleKey || googleTilesConfigured).map((option) => (
        <button key={option.id} data-basemap={option.id} type="button" aria-pressed={basemap === option.id} aria-label={option.label} title={option.title} onClick={() => onBasemapChange(option.id)} className={`inline-flex h-8 items-center gap-1.5 rounded-full text-xs font-semibold transition ${option.look.shape} ${basemap === option.id ? "bg-emerald-600 text-white shadow-sm" : "text-slate-600 hover:bg-white hover:text-slate-900"}`}>
          <span aria-hidden="true" className="material-symbols-outlined text-[18px]">{option.icon}</span>
          <span className={option.look.text}>{option.label}</span>
        </button>
      ))}
    </div>
  );
}

export default function GisWorkspace({ children, consoleOpen, onConsoleChange, onExpand, basemap, onBasemapChange, googleTilesConfigured }: {
  children: ReactNode;
  consoleOpen: boolean;
  onConsoleChange: (open: boolean) => void;
  onExpand: () => void;
  basemap: GisBasemap;
  onBasemapChange: (basemap: GisBasemap) => void;
  googleTilesConfigured: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = ref.current!;
    const resize = () => {
      const bounds = element.getBoundingClientRect();
      const top = bounds.top + window.scrollY;
      element.style.setProperty("--gis-top", `${top}px`);
      element.style.setProperty("--gis-left", `${bounds.left}px`);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(element.parentElement!);
    window.addEventListener("resize", resize);
    return () => { observer.disconnect(); window.removeEventListener("resize", resize); };
  }, []);

  return (
    <div ref={ref} className={`${styles.workspace} relative -mx-4 -mb-4 -mt-4 flex min-h-0 flex-col overflow-hidden bg-[#101b17] md:-mx-7 md:-mb-6 md:-mt-6`} data-console-open={consoleOpen}>
      <div data-gis-toolbar className="flex shrink-0 items-center justify-between gap-2 border-y border-slate-200 bg-white px-3 py-2">
        <h2 className="text-xs font-bold tracking-widest text-emerald-900">GAIA GIS</h2>
        <div className="flex min-w-0 items-center gap-2">
          <div id="gis-toolbar-tools" className="flex shrink-0 items-center gap-1" />
          <GisBasemapControl {...{ basemap, onBasemapChange, googleTilesConfigured }} />
          <button type="button" aria-label="Vista estesa" onClick={onExpand} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-950 px-2.5 text-xs font-semibold text-white sm:px-3">
            <span aria-hidden="true" className="material-symbols-outlined text-[18px]">fullscreen</span>
            <span className="hidden sm:inline">Vista estesa</span>
          </button>
          <button type="button" aria-label={consoleOpen ? "Nascondi Console GIS" : "Apri Console GIS"} aria-expanded={consoleOpen} aria-controls="gis-console" onClick={() => onConsoleChange(!consoleOpen)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-xs font-semibold text-emerald-900 sm:px-3">
            <span aria-hidden="true" className="material-symbols-outlined text-[18px]">tune</span>
            <span className="hidden sm:inline">{consoleOpen ? "Nascondi Console GIS" : "Apri Console GIS"}</span>
          </button>
        </div>
      </div>
      {children}
    </div>
  );
}
