import { OperazioniCollectionPanel } from "@/components/operazioni/collection-layout";

export type StorageUsageVariant = "danger" | "warning" | "success";

const USAGE_BAR_CLASS: Record<StorageUsageVariant, string> = {
  danger: "bg-rose-500",
  warning: "bg-amber-500",
  success: "bg-emerald-500",
};

type StorageStatusPanelProps = {
  isLoading: boolean;
  alertCount: number;
  percentageUsed: number;
  usageVariant: StorageUsageVariant;
  usedLabel: string;
  quotaLabel: string;
};

export function StorageStatusPanel({
  isLoading,
  alertCount,
  percentageUsed,
  usageVariant,
  usedLabel,
  quotaLabel,
}: StorageStatusPanelProps) {
  return (
    <OperazioniCollectionPanel
      title="Stato storage"
      description="Dettagli dell'ultimo rilievo quota e segnalazione delle soglie già oltrepassate."
      count={alertCount}
    >
      {isLoading ? (
        <p className="text-sm text-gray-500">Caricamento storage in corso.</p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1.15fr,0.85fr]">
          <div className="rounded-2xl border border-[#e6ebe5] bg-[#fbfcfa] p-5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#667267]">Occupazione</p>
            <div className="mt-4 h-3 overflow-hidden rounded-full bg-[#e8ede8]">
              <div
                className={`h-full rounded-full ${USAGE_BAR_CLASS[usageVariant]}`}
                style={{ width: `${Math.min(percentageUsed, 100)}%` }}
              />
            </div>
            <p className="mt-3 text-sm text-gray-600">{usedLabel} usati su {quotaLabel}.</p>
          </div>
          <div className="rounded-2xl border border-[#e6ebe5] bg-[#fbfcfa] p-5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#667267]">Alert live</p>
            <p className="mt-3 text-sm text-gray-600">
              {alertCount > 0 ? `${alertCount} soglie attive richiedono presidio.` : "Nessuna soglia attiva al momento."}
            </p>
          </div>
        </div>
      )}
    </OperazioniCollectionPanel>
  );
}
