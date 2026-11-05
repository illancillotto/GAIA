"use client";

import type { Dispatch, SetStateAction } from "react";

import { UnresolvedTransactionRow, type VehicleOption } from "@/components/operazioni/unresolved-transaction-row";
import { isAssigned, type WizardGroup } from "@/components/operazioni/use-fleet-transactions-wizard-state";

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString("it-IT", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  } catch {
    return iso;
  }
}

type WizardGroupHeaderProps = {
  group: WizardGroup;
  groupSearch: string;
  options: VehicleOption[];
  allSame: boolean;
  groupSel: string | undefined;
  vehicles: VehicleOption[];
  setVehicleSearch: Dispatch<SetStateAction<Record<string, string>>>;
  setGroupVehicle: (group: WizardGroup, vehicleId: string) => void;
};

// Group label with the batch vehicle selector applied to every row of the group.
function WizardGroupHeader({
  group,
  groupSearch,
  options,
  allSame,
  groupSel,
  vehicles,
  setVehicleSearch,
  setGroupVehicle,
}: WizardGroupHeaderProps) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <p className="text-sm font-semibold text-gray-900">{group.label}</p>
        <p className="mt-0.5 text-xs text-gray-500">
          {group.rows[0]?.reason_type === "no_card_operator" ? "Tessera senza operatore" : "Operatore senza mezzo assegnato"}
          {" · "}{group.rows.length} transazione{group.rows.length > 1 ? "i" : ""}
        </p>
      </div>
      {/* batch vehicle selector */}
      <div className="w-full sm:w-64">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-500 mb-1">
          Applica veicolo a tutto il gruppo
        </p>
        <input
          type="text"
          className="form-control w-full text-xs"
          placeholder="Cerca veicolo..."
          value={groupSearch}
          onChange={(e) => setVehicleSearch((prev) => ({ ...prev, [group.key]: e.target.value }))}
        />
        {groupSearch && (
          <div className="mt-1 max-h-40 overflow-y-auto rounded-[12px] border border-[#e6ebe5] bg-white shadow-sm">
            {options.length === 0 ? (
              <p className="px-3 py-2 text-xs text-gray-400">Nessun veicolo trovato</p>
            ) : (
              options.map((v) => (
                <button
                  key={v.id}
                  className="block w-full px-3 py-2 text-left text-xs text-gray-800 hover:bg-[#f0f7f3] transition"
                  onClick={() => {
                    setGroupVehicle(group, v.id);
                    setVehicleSearch((prev) => ({ ...prev, [group.key]: v.label }));
                  }}
                >
                  {v.label}
                </button>
              ))
            )}
          </div>
        )}
        {allSame && isAssigned(groupSel) && (
          <p className="mt-1 text-[10px] text-emerald-700 font-semibold">
            ✓ {vehicles.find((v) => v.id === groupSel)?.label}
          </p>
        )}
      </div>
    </div>
  );
}

type WizardGroupListProps = {
  groups: WizardGroup[];
  vehicleSearch: Record<string, string>;
  selections: Record<number, string>;
  vehicles: VehicleOption[];
  filteredVehicles: (search: string) => VehicleOption[];
  setVehicleSearch: Dispatch<SetStateAction<Record<string, string>>>;
  setGroupVehicle: (group: WizardGroup, vehicleId: string) => void;
  setSelections: Dispatch<SetStateAction<Record<number, string>>>;
};

// Scrollable list of the unresolved groups, each with its header and its rows.
export function WizardGroupList({
  groups,
  vehicleSearch,
  selections,
  vehicles,
  filteredVehicles,
  setVehicleSearch,
  setGroupVehicle,
  setSelections,
}: WizardGroupListProps) {
  return (
    <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
      {groups.map((group) => {
        const groupSearch = vehicleSearch[group.key] ?? "";
        const options = filteredVehicles(groupSearch);
        // Check if all rows in group have same selection
        const groupSel = selections[group.rows[0].row_index];
        const allSame = group.rows.every((r) => selections[r.row_index] === groupSel);

        return (
          <div key={group.key} className="rounded-[20px] border border-[#e6ebe5] bg-[#fbfcfa] p-4">
            {/* group header */}
            <WizardGroupHeader
              group={group}
              groupSearch={groupSearch}
              options={options}
              allSame={allSame}
              groupSel={groupSel}
              vehicles={vehicles}
              setVehicleSearch={setVehicleSearch}
              setGroupVehicle={setGroupVehicle}
            />

            {/* individual rows */}
            <div className="mt-4 space-y-2">
              {group.rows.map((row) => {
                const sel = selections[row.row_index];
                const selectedVehicle = isAssigned(sel) ? vehicles.find((v) => v.id === sel) : null;
                return (
                  <UnresolvedTransactionRow
                    key={row.row_index}
                    row={row}
                    sel={sel}
                    selectedVehicle={selectedVehicle}
                    fueledAtLabel={formatDate(row.fueled_at_iso)}
                    setSelections={setSelections}
                  />
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
