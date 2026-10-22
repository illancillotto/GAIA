// Classi della riga "Stato per entity" del workspace Bonifica sync, per tabella compatta (embedded) o regolare.
// Ogni valore e il frammento variabile della classe: le parti fisse restano nel markup.
export const BONIFICA_SYNC_ROW_CLASSES = {
  compact: {
    entityCell: "min-w-[11rem]",
    entityLabel: "text-[12px] leading-4",
    entityKey: "text-[10px] leading-4",
    badge: "px-1.5 py-0.5 text-[10px]",
    progressCell: "min-w-[8.5rem]",
    progressTrack: "h-2",
    progressLabel: "text-[10px] text-gray-500",
    metricCell: "text-[11px] text-gray-600",
    detailCell: "max-w-[20ch] text-[10px]",
    actionsGap: "gap-1.5",
    actionText: "text-[11px]",
  },
  regular: {
    entityCell: "min-w-[14rem]",
    entityLabel: "",
    entityKey: "text-xs",
    badge: "px-2 py-1 text-[11px]",
    progressCell: "min-w-[11rem]",
    progressTrack: "h-2.5",
    progressLabel: "text-xs text-gray-500",
    metricCell: "text-sm text-gray-600",
    detailCell: "max-w-[42ch] text-xs",
    actionsGap: "gap-2",
    actionText: "text-sm",
  },
} as const;
