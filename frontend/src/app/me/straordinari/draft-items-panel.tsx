import { EmptyState } from "@/components/ui/empty-state";
import { DocumentIcon } from "@/components/ui/icons";

export type DraftItem = {
  recordId: string;
  workDate: string;
  startTime: string | null;
  endTime: string | null;
  durationMinutes: number;
  durationLabel: string;
  originalDurationMinutes: number;
  pauseDeductionMinutes: number;
  lunchBreakMinutes: number | null;
  durationAdjustmentReason: string | null;
  selected: boolean;
  motivation: string;
};

export type PauseFilter = "all" | "adjusted" | "plain";

type DraftItemUpdater = (recordId: string, patch: Partial<DraftItem>) => void;

function formatDateLabel(value: string): string {
  return new Intl.DateTimeFormat("it-IT", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(`${value}T00:00:00`));
}

export function formatDurationLabel(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return `${String(hours).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
}

export function isAlignedToPostPauseBand(item: DraftItem): boolean {
  return item.pauseDeductionMinutes === 0 && item.originalDurationMinutes !== item.durationMinutes;
}

export function matchesPauseFilter(item: DraftItem, pauseFilter: PauseFilter): boolean {
  if (pauseFilter === "adjusted") return item.pauseDeductionMinutes > 0;
  if (pauseFilter === "plain") return item.pauseDeductionMinutes === 0 && item.originalDurationMinutes === item.durationMinutes;
  return true;
}

function DraftItemRow({ item, onUpdate }: { item: DraftItem; onUpdate: DraftItemUpdater }) {
  return (
    <div className="grid grid-cols-[44px_150px_110px_1fr] gap-3 border-b border-gray-100 px-4 py-3 last:border-b-0">
      <input
        aria-label={`Includi ${formatDateLabel(item.workDate)}`}
        checked={item.selected}
        className="mt-2 h-4 w-4"
        type="checkbox"
        onChange={(event) => onUpdate(item.recordId, { selected: event.target.checked })}
      />
      <div>
        <p className="text-sm font-semibold text-gray-900">{formatDateLabel(item.workDate)}</p>
        <p className="mt-1 text-xs text-gray-500">
          {item.startTime && item.endTime ? `${item.startTime}-${item.endTime}` : "Orario da verificare"}
        </p>
      </div>
      <div className="pt-2">
        <p className="text-sm font-semibold text-emerald-800">{item.durationLabel}</p>
        {item.pauseDeductionMinutes > 0 ? (
          <p className="mt-1 text-xs font-medium text-amber-700">
            Da {formatDurationLabel(item.originalDurationMinutes)}, pausa -{formatDurationLabel(item.pauseDeductionMinutes)}
          </p>
        ) : null}
        {isAlignedToPostPauseBand(item) ? (
          <p className="mt-1 text-xs font-medium text-sky-700">
            Da {formatDurationLabel(item.originalDurationMinutes)} a {item.durationLabel}
          </p>
        ) : null}
        {item.lunchBreakMinutes !== null && item.pauseDeductionMinutes === 0 ? (
          <p className="mt-1 text-xs text-gray-500">Pausa rilevata: {formatDurationLabel(item.lunchBreakMinutes)}</p>
        ) : null}
      </div>
      <div>
        {item.durationAdjustmentReason ? <p className="mb-2 rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">{item.durationAdjustmentReason}</p> : null}
        <textarea
          aria-label={`Motivazione ${formatDateLabel(item.workDate)}`}
          className="form-control min-h-[74px]"
          value={item.motivation}
          placeholder="Es. intervento urgente, reperibilità, chiusura servizio..."
          onChange={(event) => onUpdate(item.recordId, { motivation: event.target.value })}
        />
      </div>
    </div>
  );
}

function DraftItemsTable({ items, onUpdate }: { items: DraftItem[]; onUpdate: DraftItemUpdater }) {
  if (items.length === 0) {
    return (
      <div className="mt-6">
        <EmptyState icon={DocumentIcon} title="Nessuna riga per questo filtro" description="Cambia filtro per rivedere le altre giornate candidate." />
      </div>
    );
  }
  return (
    <div className="mt-6 overflow-hidden rounded-2xl border border-gray-100">
      <div className="grid grid-cols-[44px_150px_110px_1fr] gap-3 border-b border-gray-100 bg-gray-50 px-4 py-3 text-xs font-semibold uppercase tracking-[0.12em] text-gray-400">
        <span />
        <span>Data</span>
        <span>Ore</span>
        <span>Motivazione</span>
      </div>
      {items.map((item) => (
        <DraftItemRow key={item.recordId} item={item} onUpdate={onUpdate} />
      ))}
    </div>
  );
}

export function DraftItemsPanel({
  adjustedItemsCount,
  alignedItemsCount,
  items,
  onPauseFilterChange,
  onUpdate,
  pauseFilter,
}: {
  adjustedItemsCount: number;
  alignedItemsCount: number;
  items: DraftItem[];
  onPauseFilterChange: (value: PauseFilter) => void;
  onUpdate: DraftItemUpdater;
  pauseFilter: PauseFilter;
}) {
  return (
    <>
      <div className="mt-5 rounded-2xl border border-amber-100 bg-amber-50/70 px-4 py-3 text-sm text-amber-900">
        <span className="font-semibold">Filtro pausa:</span> le giornate con entrata al mattino e uscita pomeridiana/serale senza pausa da almeno 30 minuti vengono rettificate
        automaticamente. Pausa detratta: {adjustedItemsCount}. Allineate alla fascia post-pausa: {alignedItemsCount}.
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {[
          ["all", "Tutte"],
          ["adjusted", "Solo pausa detratta"],
          ["plain", "Senza rettifica"],
        ].map(([value, label]) => (
          <button key={value} className={pauseFilter === value ? "btn-primary" : "btn-secondary"} type="button" onClick={() => onPauseFilterChange(value as PauseFilter)}>
            {label}
          </button>
        ))}
      </div>

      <DraftItemsTable items={items} onUpdate={onUpdate} />
    </>
  );
}
