import type { ChangeEvent } from "react";

import type { CruscottoState, SortKey } from "./use-cruscotto-state";

export type CruscottoActions = ReturnType<typeof createCruscottoActions>;

export function createCruscottoActions(state: CruscottoState) {
  function toggleStatus(status: string): void {
    state.setPage(1);
    state.setSelectedStatuses((current) =>
      current.includes(status) ? current.filter((item) => item !== status) : [...current, status],
    );
  }

  function applySingleStatus(status: string): void {
    state.setPage(1);
    state.setSelectedStatuses([status]);
  }

  function clearFilters(): void {
    state.setSelectedStatuses([]);
    state.setAreaCode("");
    state.setReporterName("");
    state.setSearch("");
    state.setDateFrom("");
    state.setDateTo("");
    state.setPage(1);
  }

  function toggleSort(nextKey: SortKey): void {
    if (state.sortKey === nextKey) {
      state.setSortDirection((current) => (current === "asc" ? "desc" : "asc"));
      return;
    }
    state.setSortKey(nextKey);
    state.setSortDirection(nextKey === "created_at" ? "desc" : "asc");
  }

  // Corpo condiviso dai cinque onChange dei filtri (area, segnalatore, date, ricerca), prima copiato cinque volte
  // salvo il setter: stessa sequenza setPage(1) e poi setter con il valore dell evento.
  function updateFilter(setValue: (value: string) => void) {
    return (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      state.setPage(1);
      setValue(event.target.value);
    };
  }

  return {
    toggleStatus,
    applySingleStatus,
    clearFilters,
    toggleSort,
    updateFilter,
  };
}
