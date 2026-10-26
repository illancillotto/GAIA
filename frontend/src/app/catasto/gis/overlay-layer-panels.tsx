import type { ImportStats, OverlayLayerState } from "@/components/catasto/gis/use-gis-archive";
import { selectOverlayLayerFillToggle } from "./overlay-popup-presentation";

type UpdateOverlayLayer = (layerKey: string, updater: (layer: OverlayLayerState) => OverlayLayerState) => void;

/** Import outcome counters shown on a workspace overlay layer card. */
export function OverlayLayerImportStats({ importStats }: { importStats: ImportStats }) {
  return (
    <div className="mt-3 grid grid-cols-3 gap-2 text-center text-[11px]">
      <div className="rounded-xl bg-emerald-50/70 px-2 py-2">
        <div className="font-semibold text-emerald-700">{importStats.found.toLocaleString("it-IT")}</div>
        <div className="text-emerald-900/45">trovate</div>
      </div>
      <div className="rounded-xl bg-indigo-50/70 px-2 py-2">
        <div className="font-semibold text-indigo-700">{importStats.withGeometry.toLocaleString("it-IT")}</div>
        <div className="text-indigo-900/45">in mappa</div>
      </div>
      <div className="rounded-xl bg-amber-50/80 px-2 py-2">
        <div className="font-semibold text-amber-700">
          {(importStats.notFound + importStats.multiple + importStats.invalid).toLocaleString("it-IT")}
        </div>
        <div className="text-amber-900/45">scarti</div>
      </div>
    </div>
  );
}

/** Fill toggle and opacity slider of a workspace overlay layer card. */
export function OverlayLayerStyleControls({ layer, updateOverlayLayer }: { layer: OverlayLayerState; updateOverlayLayer: UpdateOverlayLayer }) {
  return (
    <div className="mt-3 rounded-xl border border-gray-100 bg-gray-50/70 px-3 py-2">
      <button
        type="button"
        onClick={() => updateOverlayLayer(layer.layer_key, (item) => ({ ...item, showFill: !(item.showFill ?? true) }))}
        className={`mb-2.5 inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium transition-all ${
          selectOverlayLayerFillToggle(layer.showFill).buttonClassName
        }`}
      >
        <span className={`h-1.5 w-1.5 rounded-full transition-colors ${selectOverlayLayerFillToggle(layer.showFill).dotClassName}`} />
        Riempimento
      </button>
      <div className="flex items-center justify-between text-[11px] text-gray-500">
        <span className="font-medium text-gray-600">Opacità</span>
        <span className="rounded-full bg-white px-2 py-0.5 font-semibold text-gray-700 shadow-sm">
          {Math.round(layer.opacity * 100)}%
        </span>
      </div>
      <input
        type="range"
        min="5"
        max="100"
        step="5"
        value={Math.round(layer.opacity * 100)}
        onChange={(e) =>
          updateOverlayLayer(layer.layer_key, (item) => ({
            ...item,
            opacity: Number(e.target.value) / 100,
          }))
        }
        className="w-full accent-emerald-600"
      />
    </div>
  );
}
