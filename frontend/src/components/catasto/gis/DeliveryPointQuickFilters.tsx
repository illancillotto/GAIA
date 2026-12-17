export type DeliveryPointQuickFilter = "all" | "with_meter" | "without_meter";

const OPTIONS: Array<{ id: DeliveryPointQuickFilter; label: string }> = [
  { id: "all", label: "Tutti" },
  { id: "with_meter", label: "Con contatore" },
  { id: "without_meter", label: "Senza contatore" },
];

export type DeliveryPointQuickFiltersProps = {
  selectedFilter: DeliveryPointQuickFilter;
  onFilterChange: (filter: DeliveryPointQuickFilter) => void;
};

export default function DeliveryPointQuickFilters({ selectedFilter, onFilterChange }: DeliveryPointQuickFiltersProps) {
  return (
    <div role="group" aria-label="Quali punti di consegna mostrare">
      <p className="text-xs font-semibold text-slate-700">Quali punti di consegna mostrare</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {OPTIONS.map((option) => (
          <button
            key={option.id}
            type="button"
            aria-pressed={selectedFilter === option.id}
            onClick={() => onFilterChange(option.id)}
            className={`min-h-9 rounded-full border px-3 text-xs font-semibold ${selectedFilter === option.id ? "border-emerald-700 bg-emerald-700 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}
