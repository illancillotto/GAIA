export function UnitCountCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl border border-[#e6ebe5] bg-white p-3">
      <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#5f6d61]">{label}</div>
      <div className="mt-2 text-[24px] font-semibold text-[#051b12]">{value}</div>
    </div>
  );
}

export function UnitSubtreeCoverage({ count }: { count: number }) {
  return (
    <div>
      <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#5f6d61]">
        Copertura del sotto-albero · {count} persone nelle sotto-unità
      </div>
      <div className="rounded-xl border border-[#e6ebe5] bg-white p-3 text-[12.5px] text-[#3a4a3f]">
        Questa unità governa anche <strong>{count}</strong> persone assegnate ai nodi figli.
        Usa il riquadro di riferimento e l&apos;albero a sinistra per confrontare rapidamente la distribuzione.
      </div>
    </div>
  );
}
