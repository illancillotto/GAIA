import type { ImportStats, OverlayLayerState } from "./gis-archive-types";

type LayerUpdate = (layer: OverlayLayerState) => OverlayLayerState;

export type LoadedListsPanelProps = {
  layers: OverlayLayerState[];
  savedBusy: boolean;
  onUpdate: (layerKey: string, update: LayerUpdate) => void;
  onCenter: (layer: OverlayLayerState) => void;
  onRemove: (layerKey: string) => void;
  onSave: (layer: OverlayLayerState) => void;
};

/** Elenchi già messi sulla mappa: nome, colore e visibilità. */
export default function LoadedListsPanel({ layers, ...actions }: LoadedListsPanelProps) {
  if (layers.length === 0) return null;
  return (
    <div className="space-y-3">
      <p className="text-xs font-semibold text-slate-700">Elenchi sulla mappa ({layers.length.toLocaleString("it-IT")})</p>
      {layers.map((layer) => <LoadedListCard key={layer.layer_key} layer={layer} {...actions} />)}
    </div>
  );
}

function LoadedListCard({ layer, savedBusy, onUpdate, onCenter, onRemove, onSave }: Omit<LoadedListsPanelProps, "layers"> & { layer: OverlayLayerState }) {
  const update = (change: Partial<OverlayLayerState>) => onUpdate(layer.layer_key, (item) => ({ ...item, ...change }));
  return (
    <div className="rounded-xl border border-slate-200 p-3">
      <div className="flex items-center justify-between gap-3">
        <label className="flex min-h-10 min-w-0 cursor-pointer items-center gap-3 text-sm font-semibold text-slate-900">
          <input type="checkbox" aria-label={`Mostra ${layer.name}`} checked={layer.visible} onChange={() => update({ visible: !layer.visible })} className="h-5 w-5 shrink-0 accent-emerald-700" />
          <span className="truncate">{layer.name || "Elenco senza nome"}</span>
        </label>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${layer.isPersisted ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}>
          {layer.isPersisted ? "Salvato" : "Non salvato"}
        </span>
      </div>
      {layer.importStats ? <ImportSummary stats={layer.importStats} /> : null}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button type="button" className="btn-secondary" onClick={() => onCenter(layer)}>Vai all&apos;elenco</button>
        <button type="button" className="btn-secondary" onClick={() => onRemove(layer.layer_key)}>Togli dalla mappa</button>
      </div>
      <LoadedListLook layer={layer} update={update} />
      <button type="button" className="btn-primary mt-3 w-full" onClick={() => onSave(layer)} disabled={savedBusy || (!layer.isPersisted && layer.importedItems.length === 0)}>
        {layer.isPersisted ? "Salva le modifiche" : "Salva l'elenco"}
      </button>
    </div>
  );
}

function ImportSummary({ stats }: { stats: ImportStats }) {
  const skipped = stats.notFound + stats.multiple + stats.invalid;
  return (
    <p className="mt-1 text-xs leading-5 text-slate-600">
      {stats.found.toLocaleString("it-IT")} trovate, {stats.withGeometry.toLocaleString("it-IT")} sulla mappa, {skipped.toLocaleString("it-IT")} scartate
    </p>
  );
}

function LoadedListLook({ layer, update }: { layer: OverlayLayerState; update: (change: Partial<OverlayLayerState>) => void }) {
  const opacity = Math.round(layer.opacity * 100);
  const showFill = layer.showFill ?? true;
  return (
    <details className="mt-2">
      <summary className="cursor-pointer py-2 text-xs font-semibold text-slate-600">Cambia nome e colore</summary>
      <div className="space-y-3 pt-1">
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <input aria-label="Nome dell'elenco" className="form-control" value={layer.name} onChange={(event) => update({ name: event.target.value })} />
          <input aria-label="Colore dell'elenco" type="color" className="h-10 w-12 cursor-pointer rounded-xl border border-slate-200 bg-white p-1" value={layer.color} onChange={(event) => update({ color: event.target.value.toUpperCase() })} />
        </div>
        <label className="flex min-h-10 cursor-pointer items-center gap-3 text-sm text-slate-900">
          <input type="checkbox" className="h-5 w-5 accent-emerald-700" checked={showFill} onChange={() => update({ showFill: !showFill })} />
          Colora l&apos;interno
        </label>
        <label className="block text-xs text-slate-700">
          Intensità del colore: {opacity}%
          <input aria-label="Intensità del colore dell'elenco" type="range" min="5" max="100" step="5" value={opacity} onChange={(event) => update({ opacity: Number(event.target.value) / 100 })} className="mt-1 w-full accent-emerald-700" />
        </label>
      </div>
    </details>
  );
}
