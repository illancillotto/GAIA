import type { PersistedUnresolvedRow } from "@/features/operazioni/api/client";

function fmtDate(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("it-IT", { day: "2-digit", month: "2-digit", year: "numeric" });
}

export function UnresolvedTransactionsTable({ items }: { items: PersistedUnresolvedRow[] }) {
  return (
    <div className="overflow-x-auto rounded-[16px] border border-[#e6ebe5]">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-[#e6ebe5] bg-[#f9faf8]">
            {["Targa", "Data", "Litri", "Motivo"].map((h) => (
              <th key={h} className="px-3 py-2.5 text-left text-[10px] font-semibold uppercase tracking-[0.18em] text-gray-500">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#f0f3ef]">
          {items.map((row) => (
            <tr key={row.id} className="bg-white hover:bg-[#f9faf8]">
              <td className="px-3 py-2 font-mono text-xs text-gray-700">{row.targa ?? "—"}</td>
              <td className="px-3 py-2 text-xs text-gray-500 whitespace-nowrap">{fmtDate(row.fueled_at_iso)}</td>
              <td className="px-3 py-2 font-mono text-xs text-gray-900">{row.liters ? `${row.liters} L` : "—"}</td>
              <td className="px-3 py-2 max-w-[200px]">
                <p className="truncate text-xs text-gray-400">{row.reason_detail}</p>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
