import type { ReactNode } from "react";

import type { UnresolvedAnomalies } from "@/features/operazioni/api/client";

function fmtL(n: number) { return `${n.toLocaleString("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} L`; }
function fmtEur(n: number) { return `€ ${n.toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`; }

function AnomalyTable({ headers, children }: { headers: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-[#e6ebe5] bg-[#f9faf8]">
            {headers.map(h => (
              <th key={h} className="px-3 py-2 text-left text-[10px] font-semibold uppercase tracking-[0.15em] text-gray-500">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#f0f3ef]">
          {children}
        </tbody>
      </table>
    </div>
  );
}

function OperatorName({ name }: { name: string | null }) {
  return <>{name ?? <span className="italic text-gray-400">N/D</span>}</>;
}

export function HighVolumeTable({ rows }: { rows: UnresolvedAnomalies["high_volume"] }) {
  return (
    <AnomalyTable headers={["Tessera", "Targa", "Operatore", "Data", "Litri", "Costo", "Stazione"]}>
      {rows.map(r => (
        <tr key={r.id} className="bg-white hover:bg-rose-50">
          <td className="px-3 py-2 font-mono text-gray-700">{r.card_code ?? "—"}</td>
          <td className="px-3 py-2 font-mono text-gray-500">{r.targa ?? "—"}</td>
          <td className="px-3 py-2 text-gray-700"><OperatorName name={r.operator_name} /></td>
          <td className="px-3 py-2 text-gray-500 whitespace-nowrap">{r.fueled_at_iso?.slice(0, 16) ?? "—"}</td>
          <td className="px-3 py-2 font-mono font-semibold text-rose-700">{fmtL(r.liters)}</td>
          <td className="px-3 py-2 font-mono text-gray-700">{fmtEur(r.total_cost)}</td>
          <td className="px-3 py-2 max-w-[180px] truncate text-gray-400">{r.station_name ?? "—"}</td>
        </tr>
      ))}
    </AnomalyTable>
  );
}

export function SameDayTable({ rows }: { rows: UnresolvedAnomalies["same_day_multiple"] }) {
  return (
    <AnomalyTable headers={["Tessera", "Operatore", "Giorno", "N rifornimenti", "Litri totali"]}>
      {rows.map((r, i) => (
        <tr key={i} className="bg-white hover:bg-amber-50">
          <td className="px-3 py-2 font-mono text-gray-700">{r.card_code ?? "—"}</td>
          <td className="px-3 py-2 text-gray-700"><OperatorName name={r.operator_name} /></td>
          <td className="px-3 py-2 text-gray-500 whitespace-nowrap">{r.day}</td>
          <td className="px-3 py-2 text-center font-semibold text-amber-700">{r.count}</td>
          <td className="px-3 py-2 font-mono font-semibold text-gray-900">{fmtL(r.tot_liters)}</td>
        </tr>
      ))}
    </AnomalyTable>
  );
}

export function NoOperatorTable({ rows }: { rows: UnresolvedAnomalies["no_operator_cards"] }) {
  return (
    <AnomalyTable headers={["Tessera", "N transazioni", "Litri totali"]}>
      {rows.map((r, i) => (
        <tr key={i} className="bg-white hover:bg-sky-50">
          <td className="px-3 py-2 font-mono text-gray-700">{r.card_code ?? "—"}</td>
          <td className="px-3 py-2 text-gray-700">{r.count}</td>
          <td className="px-3 py-2 font-mono text-gray-700">{fmtL(r.tot_liters)}</td>
        </tr>
      ))}
    </AnomalyTable>
  );
}
