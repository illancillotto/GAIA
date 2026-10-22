// Classi del contenitore mappa GIS per la vista normale e per la vista estesa (overlay a schermo intero).
// I valori sono le classi complete dei quattro nodi che cambiano insieme a `isExpanded`.
export const GIS_MAP_LAYOUT_CLASSES = {
  normal: {
    frame: "h-full bg-[#101b17]",
    body: "h-full",
    mapFrame: "relative h-full",
    map: "min-h-0 rounded-none",
  },
  expanded: {
    frame: "fixed inset-0 z-50 flex flex-col",
    body: "relative pointer-events-none flex min-h-0 flex-1 gap-3 p-3",
    mapFrame: "pointer-events-auto relative min-h-0 flex-1 overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-black/5",
    map: "min-h-0 h-full rounded-2xl",
  },
} as const;
