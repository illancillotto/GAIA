import type { PersistedUnresolvedRow } from "@/features/operazioni/api/client";
import { cn } from "@/lib/cn";

const statusTone: Record<string, string> = {
  pending: "bg-amber-50 text-amber-700",
  resolved: "bg-emerald-50 text-emerald-700",
  skipped: "bg-gray-100 text-gray-500",
};
const statusLabel: Record<string, string> = {
  pending: "In attesa",
  resolved: "Risolto",
  skipped: "Ignorato",
};

function fmtDate(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("it-IT", { day: "2-digit", month: "2-digit", year: "numeric" });
}

export function UnresolvedTransactionsTable({
  items,
  skipping,
  onResolve,
  onSkip,
}: {
  items: PersistedUnresolvedRow[];
  skipping: string | null;
  onResolve: (row: PersistedUnresolvedRow) => void;
  onSkip: (id: string) => Promise<void>;
}) {
  return (
    <div className="overflow-x-auto rounded-[16px] border border-[#e6ebe5]">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-[#e6ebe5] bg-[#f9faf8]">
            {["Stato", "Data import", "Targa", "Data", "Litri", "Motivo", ""].map((h) => (
              <th key={h} className="px-3 py-2.5 text-left text-[10px] font-semibold uppercase tracking-[0.18em] text-gray-500">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#f0f3ef]">
          {items.map((row) => (
            <tr key={row.id} className="bg-white hover:bg-[#f9faf8]">
              <td className="px-3 py-2.5">
                <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold", statusTone[row.status] ?? "bg-gray-100 text-gray-600")}>
                  {statusLabel[row.status] ?? row.status}
                </span>
              </td>
              <td className="px-3 py-2.5 text-gray-500 whitespace-nowrap">{fmtDate(row.created_at)}</td>
              <td className="px-3 py-2.5 font-mono text-xs text-gray-700">{row.targa ?? "—"}</td>
              <td className="px-3 py-2.5 text-gray-500 whitespace-nowrap">{fmtDate(row.fueled_at_iso)}</td>
              <td className="px-3 py-2.5 font-mono text-gray-900">{row.liters ? `${row.liters} L` : "—"}</td>
              <td className="px-3 py-2.5 max-w-[240px]">
                <p className="truncate text-xs text-gray-500">{row.reason_detail}</p>
              </td>
              <td className="px-3 py-2.5">
                {row.status === "pending" && (
                  <div className="flex gap-2">
                    <button
                      onClick={() => onResolve(row)}
                      className="rounded-full bg-[#4a7c59] px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-[#3d6b4a]"
                    >
                      Risolvi
                    </button>
                    <button
                      onClick={() => void onSkip(row.id)}
                      disabled={skipping === row.id}
                      className="rounded-full border border-[#d8dfd8] px-2.5 py-1 text-[10px] font-semibold text-gray-500 hover:bg-gray-50 disabled:opacity-40"
                    >
                      Ignora
                    </button>
                  </div>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
