"use client";

import { useMemo, useState } from "react";
import * as XLSX from "xlsx";

import { catastoGetIndiciRuoloEsclusi } from "@/lib/api/catasto";
import { getStoredAccessToken } from "@/lib/auth";
import type { CatIndiceRuoloExcludedParticella } from "@/types/catasto";

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function buildExcludedExcelRows(rows: CatIndiceRuoloExcludedParticella[]) {
  return rows.map((row) => ({
    Motivo: row.reason_label,
    Comune: row.comune_nome ?? "",
    Foglio: row.foglio,
    Particella: row.particella,
    Subalterno: row.subalterno ?? "",
    "Righe ruolo": row.righe_ruolo_count,
    "Superficie irrigata (ha)": Number(Number(row.superficie_irrigata_ha).toFixed(4)),
    "Importo ruolo (EUR)": Number(Number(row.importo_ruolo).toFixed(2)),
    "0648 Manut. (EUR)": Number(Number(row.importo_ruolo_manutenzione).toFixed(2)),
    "0668 Irrig. (EUR)": Number(Number(row.importo_ruolo_irrigazione).toFixed(2)),
    "0985 Ist. (EUR)": Number(Number(row.importo_ruolo_istituzionale).toFixed(2)),
    "Catasto corrente": row.catasto_is_current == null ? "" : row.catasto_is_current ? "si" : "no",
    "Distretto catasto": row.catasto_num_distretto ?? "",
    "ID cat_particella": row.cat_particella_id ?? "",
    Avvisi: row.avvisi.join(", "),
    Nominativi: row.nominativi.join(", "),
    Partite: row.partite.join(", "),
  }));
}

export function useRuoloExcludedRows() {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [excludedRows, setExcludedRows] = useState<CatIndiceRuoloExcludedParticella[] | null>(null);
  const [isLoadingExcludedRows, setIsLoadingExcludedRows] = useState(false);
  const [excludedRowsError, setExcludedRowsError] = useState<string | null>(null);
  const visibleExcludedRows = useMemo(() => excludedRows ?? [], [excludedRows]);
  return {
    isModalOpen,
    setIsModalOpen,
    excludedRows,
    setExcludedRows,
    isLoadingExcludedRows,
    setIsLoadingExcludedRows,
    excludedRowsError,
    setExcludedRowsError,
    visibleExcludedRows,
  };
}

export function createRuoloExcludedRowsActions(
  excluded: ReturnType<typeof useRuoloExcludedRows>,
  anno: number | null | undefined,
) {
  async function openExcludedRowsModal(): Promise<void> {
    excluded.setIsModalOpen(true);
    if (excluded.excludedRows != null || excluded.isLoadingExcludedRows) {
      return;
    }
    const token = getStoredAccessToken();
    if (!token) {
      excluded.setExcludedRowsError("Sessione non disponibile: effettua nuovamente l'accesso.");
      return;
    }
    excluded.setIsLoadingExcludedRows(true);
    excluded.setExcludedRowsError(null);
    try {
      const response = await catastoGetIndiciRuoloEsclusi(token, anno ?? undefined);
      excluded.setExcludedRows(response.items);
    } catch (error) {
      excluded.setExcludedRowsError(error instanceof Error ? error.message : "Errore caricamento particelle escluse.");
    } finally {
      excluded.setIsLoadingExcludedRows(false);
    }
  }

  function exportExcludedRows(): void {
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(buildExcludedExcelRows(excluded.visibleExcludedRows)), `Esclusi ${anno ?? "nd"}`);
    const output = XLSX.write(workbook, { type: "array", bookType: "xlsx" });
    triggerDownload(
      new Blob([output], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
      `particelle-ruolo-escluse-indici-${anno ?? "nd"}.xlsx`,
    );
  }

  return {
    openExcludedRowsModal,
    exportExcludedRows,
  };
}
