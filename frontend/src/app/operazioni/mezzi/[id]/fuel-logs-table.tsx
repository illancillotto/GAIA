import type { VehicleFuelLogItem } from "@/features/operazioni/api/client";
import { cn } from "@/lib/cn";

import { fmtDate, fmtNum } from "./vehicle-format";

export function isStorno(log: VehicleFuelLogItem) {
  return Number(log.liters) < 0;
}

// One storno check selects every tone of the row; cn() merges them exactly as the inline ternaries did.
const STORNO_TONE = { row: "bg-amber-50 hover:bg-amber-50", liters: "text-amber-700", cost: "text-amber-700" };
const REGULAR_TONE = { row: "", liters: "text-gray-900", cost: "text-gray-700" };

function FuelLogRow({ log }: { log: VehicleFuelLogItem }) {
  const storno = isStorno(log);
  const tone = storno ? STORNO_TONE : REGULAR_TONE;
  return (
    <tr className={cn("bg-white hover:bg-[#f9faf8]", tone.row)}>
      <td className="px-3 py-2.5 text-gray-700 whitespace-nowrap">{fmtDate(log.fueled_at)}</td>
      <td className={cn("px-3 py-2.5 font-mono font-semibold", tone.liters)}>
        {fmtNum(log.liters)} L
      </td>
      <td className={cn("px-3 py-2.5 font-mono", tone.cost)}>
        {log.total_cost ? `€ ${fmtNum(log.total_cost)}` : "—"}
      </td>
      <td className="px-3 py-2.5 text-gray-500">{log.odometer_km ? `${fmtNum(log.odometer_km, 0)} km` : "—"}</td>
      <td className="px-3 py-2.5 text-gray-500 max-w-[140px] truncate">{log.station_name ?? "—"}</td>
      <td className="px-3 py-2.5">
        {storno && (
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-700">
            Storno
          </span>
        )}
      </td>
    </tr>
  );
}

export function FuelLogsTable({ items }: { items: VehicleFuelLogItem[] }) {
  return (
    <div className="overflow-x-auto rounded-[16px] border border-[#e6ebe5]">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-[#e6ebe5] bg-[#f9faf8]">
            {["Data", "Litri", "Costo", "Km", "Stazione", ""].map((h) => (
              <th key={h} className="px-3 py-2.5 text-left text-[10px] font-semibold uppercase tracking-[0.18em] text-gray-500">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#f0f3ef]">
          {items.map((log) => (
            <FuelLogRow key={log.id} log={log} />
          ))}
        </tbody>
      </table>
    </div>
  );
}
