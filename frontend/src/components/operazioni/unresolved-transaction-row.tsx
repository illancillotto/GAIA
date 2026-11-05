"use client";

import type { Dispatch, SetStateAction } from "react";

import type { UnresolvedRow } from "@/features/operazioni/api/client";

export type VehicleOption = { id: string; label: string };

type UnresolvedTransactionRowProps = {
  row: UnresolvedRow;
  sel: string | undefined;
  selectedVehicle: VehicleOption | null | undefined;
  fueledAtLabel: string;
  setSelections: Dispatch<SetStateAction<Record<number, string>>>;
};

// One unresolved transaction inside a wizard group: details, assigned vehicle and skip/restore toggle.
export function UnresolvedTransactionRow({
  row,
  sel,
  selectedVehicle,
  fueledAtLabel,
  setSelections,
}: UnresolvedTransactionRowProps) {
  return (
    <div
      className={`flex flex-wrap items-center gap-3 rounded-[14px] border px-3 py-2.5 text-xs transition ${
        sel === "skip" ? "border-gray-200 bg-gray-50 opacity-50" :
        selectedVehicle ? "border-emerald-200 bg-emerald-50" :
        "border-[#e6ebe5] bg-white"
      }`}
    >
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-gray-800">
          Riga {row.row_index} — {fueledAtLabel}
        </p>
        <p className="mt-0.5 text-gray-500">
          {row.liters ? `${row.liters} L` : ""}
          {row.total_cost ? ` · €${row.total_cost}` : ""}
          {row.targa ? ` · Targa: ${row.targa}` : ""}
        </p>
        {selectedVehicle && (
          <p className="mt-0.5 text-emerald-700 font-semibold">{selectedVehicle.label}</p>
        )}
      </div>
      <div className="flex gap-1.5">
        {sel === "skip" ? (
          <button
            className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-[10px] font-semibold text-amber-700 hover:bg-amber-100"
            onClick={() => setSelections((prev) => { const n = { ...prev }; delete n[row.row_index]; return n; })}
          >
            Ripristina
          </button>
        ) : (
          <button
            className="rounded-full border border-gray-200 bg-white px-2.5 py-1 text-[10px] font-semibold text-gray-600 hover:bg-gray-50"
            onClick={() => setSelections((prev) => ({ ...prev, [row.row_index]: "skip" }))}
          >
            Salta
          </button>
        )}
      </div>
    </div>
  );
}
