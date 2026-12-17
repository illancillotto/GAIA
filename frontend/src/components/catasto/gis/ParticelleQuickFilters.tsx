export type ParticelleQuickFilter = "all" | "ruolo" | "ruolo_inferito";

const OPTIONS: Array<{ id: ParticelleQuickFilter; label: string }> = [
  { id: "all", label: "Tutte" },
  { id: "ruolo", label: "A ruolo" },
  { id: "ruolo_inferito", label: "Ruolo inferito" },
];

export default function ParticelleQuickFilters({ selected, onSelect }: { selected: ParticelleQuickFilter; onSelect: (filter: ParticelleQuickFilter) => void }) {
  return (
    <div role="group" aria-label="Quali particelle mostrare">
      <p className="text-xs font-semibold text-slate-700">Quali particelle mostrare</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {OPTIONS.map((option) => (
          <button
            key={option.id}
            type="button"
            aria-pressed={selected === option.id}
            onClick={() => onSelect(option.id)}
            className={`min-h-9 rounded-full border px-3 text-xs font-semibold ${selected === option.id ? "border-emerald-700 bg-emerald-700 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}
