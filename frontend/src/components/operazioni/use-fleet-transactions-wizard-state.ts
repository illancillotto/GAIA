import { useEffect, useMemo, useState } from "react";

import type { VehicleOption } from "@/components/operazioni/unresolved-transaction-row";
import { getVehicles, resolveFleetTransactions, type UnresolvedRow } from "@/features/operazioni/api/client";
import { errorMessageOr } from "@/lib/presentation";

// Group unresolved rows by operator_name (or card_code for no_card_operator)
function groupKey(row: UnresolvedRow): string {
  if (row.operator_name) return `op:${row.operator_name}`;
  return `card:${row.card_code ?? row.targa ?? "?"}`;
}

function groupLabel(row: UnresolvedRow): string {
  if (row.operator_name) return row.operator_name;
  return row.card_code ? `Tessera ${row.card_code}` : row.targa ?? "?";
}

export function isAssigned(sel: string | undefined): sel is string {
  return Boolean(sel) && sel !== "skip";
}

// State, vehicle loading and row grouping of the unresolved transactions wizard.
export function useWizardStepState(unresolved: UnresolvedRow[]) {
  const [vehicles, setVehicles] = useState<VehicleOption[]>([]);
  const [vehicleSearch, setVehicleSearch] = useState<Record<string, string>>({});
  // vehicle_id per row_index (string "skip" = explicit skip)
  const [selections, setSelections] = useState<Record<number, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getVehicles({ page_size: "500" })
      .then((data) => {
        const items = (data.items ?? []) as Array<{ id: string; plate_number: string | null; code: string | null; description: string | null }>;
        setVehicles(items.map((v) => ({
          id: v.id,
          label: [v.plate_number, v.code, v.description].filter(Boolean).join(" · ") || v.id,
        })));
      })
      .catch(() => {/* ignore */});
  }, []);

  // Group rows by operator/card for batch assignment
  const groups = useMemo(() => {
    const map = new Map<string, { label: string; rows: UnresolvedRow[] }>();
    for (const row of unresolved) {
      const key = groupKey(row);
      if (!map.has(key)) map.set(key, { label: groupLabel(row), rows: [] });
      map.get(key)!.rows.push(row);
    }
    return Array.from(map.entries()).map(([key, val]) => ({ key, ...val }));
  }, [unresolved]);

  return {
    vehicles,
    vehicleSearch,
    setVehicleSearch,
    selections,
    setSelections,
    submitting,
    setSubmitting,
    error,
    setError,
    groups,
  };
}

export type WizardStepState = ReturnType<typeof useWizardStepState>;

export type WizardGroup = WizardStepState["groups"][number];

// Batch assignment, vehicle search and submission of the wizard resolutions.
export function createWizardStepActions(
  state: WizardStepState,
  unresolved: UnresolvedRow[],
  onDone: (imported: number) => void,
) {
  function setGroupVehicle(group: (typeof state.groups)[number], vehicleId: string) {
    state.setSelections((prev) => {
      const next = { ...prev };
      for (const row of group.rows) next[row.row_index] = vehicleId;
      return next;
    });
  }

  function filteredVehicles(search: string): VehicleOption[] {
    if (!search.trim()) return state.vehicles.slice(0, 50);
    const q = search.toLowerCase();
    return state.vehicles.filter((v) => v.label.toLowerCase().includes(q)).slice(0, 50);
  }

  async function handleSubmit() {
    const resolutions = unresolved
      .filter((row) => isAssigned(state.selections[row.row_index]))
      .map((row) => ({
        vehicle_id: state.selections[row.row_index],
        fueled_at_iso: row.fueled_at_iso ?? "",
        liters: row.liters ?? "0",
        total_cost: row.total_cost,
        odometer_km: row.odometer_km,
        card_code: row.card_code,
        station_name: row.station_name,
        notes_extra: row.notes_extra,
        unresolved_id: row.db_id ?? null,
      }));

    state.setSubmitting(true);
    state.setError(null);
    try {
      const result = await resolveFleetTransactions(resolutions);
      onDone(result.imported);
    } catch (err) {
      state.setError(errorMessageOr(err, "Errore durante la risoluzione"));
    } finally {
      state.setSubmitting(false);
    }
  }

  return {
    setGroupVehicle,
    filteredVehicles,
    handleSubmit,
  };
}
