import type { PersistedUnresolvedRow } from "@/features/operazioni/api/client";

export type VehicleOption = { id: string; name: string; code: string; plate_number: string | null };

export function ResolveModalHeader({ row }: { row: PersistedUnresolvedRow }) {
  return (
    <div className="border-b border-[#e8ede7] px-6 py-4">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gray-500">Risolvi transazione</p>
      <p className="mt-0.5 text-sm font-medium text-gray-900">
        {row.targa} · {row.fueled_at_iso?.slice(0, 10)} · {row.liters} L
      </p>
    </div>
  );
}

export function VehicleSearchField({
  value,
  onChange,
  results,
  onSelect,
  selected,
}: {
  value: string;
  onChange: (value: string) => void;
  results: VehicleOption[];
  onSelect: (vehicle: VehicleOption) => void;
  selected: { id: string; name: string } | null;
}) {
  return (
    <div>
      <label className="text-xs font-semibold uppercase tracking-[0.15em] text-gray-500">
        Cerca mezzo
      </label>
      <input
        className="mt-1.5 w-full rounded-[10px] border border-[#d8dfd8] px-3 py-2 text-sm focus:border-[#4a7c59] focus:outline-none"
        placeholder="Targa, codice o nome..."
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {results.length > 0 && (
        <ul className="mt-1 rounded-[10px] border border-[#e4e8e2] bg-white shadow-sm">
          {results.map((v) => (
            <li key={v.id}>
              <button
                onClick={() => onSelect(v)}
                className="w-full px-3 py-2 text-left text-sm hover:bg-[#f4f7f3]"
              >
                <span className="font-medium">{v.name}</span>
                <span className="ml-2 text-gray-400">{v.plate_number ?? v.code}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {selected && (
        <p className="mt-1.5 text-xs text-emerald-700">
          Selezionato: <strong>{selected.name}</strong>
        </p>
      )}
    </div>
  );
}
