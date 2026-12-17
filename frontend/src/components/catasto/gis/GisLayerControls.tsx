"use client";

import type { Dispatch, SetStateAction } from "react";

type Setter<T> = Dispatch<SetStateAction<T>>;

function LayerToggle({ label, active, setActive }: { label: string; active: boolean; setActive: Setter<boolean> }) {
  const toggle = () => setActive((value) => !value);
  return <label className="flex min-h-10 cursor-pointer items-center gap-3 text-sm text-slate-900"><input type="checkbox" className="h-5 w-5 shrink-0 accent-emerald-700" checked={active} onChange={toggle} />{label}</label>;
}

function LayerOpacity({ label, value, onChange }: { label: string; value: number; onChange: Setter<number> }) {
  return (
    <label className="block text-xs text-slate-700"><span className="flex items-center justify-between"><span>{label}</span><span className="font-semibold">{Math.round(value * 100)}%</span></span>
      <input aria-label={label} type="range" min="0" max="1" step="0.05" value={value} onChange={(event) => onChange(Number(event.target.value))} className="mt-1 w-full accent-emerald-700" /></label>
  );
}

export type GisLayerControlsProps = {
  showDistretti: boolean; setShowDistretti: Setter<boolean>;
  showDistrettiFill: boolean; setShowDistrettiFill: Setter<boolean>;
  showParticelleFill: boolean; setShowParticelleFill: Setter<boolean>;
  showDeliveryPoints: boolean; setShowDeliveryPoints: Setter<boolean>;
  highlightSelected: boolean; setHighlightSelected: Setter<boolean>;
  distrettiOpacity: number; setDistrettiOpacity: Setter<number>;
  particelleOpacity: number; setParticelleOpacity: Setter<number>;
};

type ColorIntensityProps = Pick<GisLayerControlsProps, "distrettiOpacity" | "setDistrettiOpacity" | "particelleOpacity" | "setParticelleOpacity">;

function ColorIntensity({ distrettiOpacity, setDistrettiOpacity, particelleOpacity, setParticelleOpacity }: ColorIntensityProps) {
  return (
    <details className="mt-1">
      <summary className="cursor-pointer py-2 text-xs font-semibold text-slate-600">Intensità dei colori</summary>
      <div className="space-y-3 pt-1">
        <LayerOpacity label="Colore dei distretti" value={distrettiOpacity} onChange={setDistrettiOpacity} />
        <LayerOpacity label="Colore delle particelle" value={particelleOpacity} onChange={setParticelleOpacity} />
      </div>
    </details>
  );
}

export default function GisLayerControls(props: GisLayerControlsProps) {
  return (
    <div>
      <LayerToggle label="Confini dei distretti" active={props.showDistretti} setActive={props.setShowDistretti} />
      <LayerToggle label="Colora i distretti" active={props.showDistrettiFill} setActive={props.setShowDistrettiFill} />
      <LayerToggle label="Colora le particelle" active={props.showParticelleFill} setActive={props.setShowParticelleFill} />
      <LayerToggle label="Punti di consegna" active={props.showDeliveryPoints} setActive={props.setShowDeliveryPoints} />
      <LayerToggle label="Evidenzia le particelle scelte" active={props.highlightSelected} setActive={props.setHighlightSelected} />
      <ColorIntensity {...props} />
    </div>
  );
}
