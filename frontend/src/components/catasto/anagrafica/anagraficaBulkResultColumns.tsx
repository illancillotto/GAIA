"use client";

import { useMemo } from "react";
import type { ColumnDef, Row } from "@tanstack/react-table";

import type { CatAnagraficaBulkRowResult } from "@/types/catasto";

import { formatHaFromMq, intestatarioDisplayName } from "./anagraficaBulkPanelModel";

type BulkInferredKind = "CF_PIVA_PARTICELLE" | "COMUNE_FOGLIO_PARTICELLA_INTESTATARI" | null;

function renderBulkInputCell(row: Row<CatAnagraficaBulkRowResult>, inferredKind: BulkInferredKind) {
  return (
    <div className="text-sm text-gray-700">
      {inferredKind === "CF_PIVA_PARTICELLE" ? (
        <>
          <p className="font-medium">{row.original.codice_fiscale_input ?? row.original.partita_iva_input ?? "—"}</p>
          <p className="text-xs text-gray-500">CF/P.IVA</p>
        </>
      ) : (
        <>
          <p className="font-medium">{row.original.comune_input ?? "—"}</p>
          <p className="text-xs text-gray-500">
            {row.original.sezione_input ? `Sez.${row.original.sezione_input} ` : ""}
            Fg.{row.original.foglio_input ?? "—"} Part.{row.original.particella_input ?? "—"}
            {row.original.sub_input ? ` Sub.${row.original.sub_input}` : ""}
          </p>
        </>
      )}
    </div>
  );
}

function renderBulkEsitoCell(row: Row<CatAnagraficaBulkRowResult>) {
  return (
    <span
      className={[
        "rounded-full px-2 py-1 text-xs font-medium",
        row.original.esito === "FOUND"
          ? "bg-emerald-50 text-emerald-700"
          : row.original.esito === "NOT_FOUND"
            ? "bg-gray-100 text-gray-700"
            : row.original.esito === "MULTIPLE_MATCHES"
              ? "bg-amber-50 text-amber-700"
              : row.original.esito === "INVALID_ROW"
                ? "bg-amber-50 text-amber-800"
                : "bg-red-50 text-red-700",
      ].join(" ")}
    >
      {row.original.esito}
    </span>
  );
}

function renderBulkDetailCell(row: Row<CatAnagraficaBulkRowResult>, inferredKind: BulkInferredKind) {
  const m = row.original.match;
  if (!m) return <span className="text-sm text-gray-400">—</span>;
  return (
    <div className="text-sm text-gray-700">
      <p className="font-medium">{m.comune ?? m.cod_comune_capacitas ?? "—"}</p>
      <p className="text-xs text-gray-500">
        Distretto: {m.num_distretto ?? "—"} · Sup. cat.: {formatHaFromMq(m.superficie_mq)}
      </p>
      {inferredKind !== "CF_PIVA_PARTICELLE" && m.intestatari.length > 0 ? (
        <p className="mt-1 text-xs text-gray-500">
          Intestatari:{" "}
          {m.intestatari
            .slice(0, 3)
            .map(intestatarioDisplayName)
            .filter(Boolean)
            .join(" · ")}
          {m.intestatari.length > 3 ? ` (+${m.intestatari.length - 3})` : ""}
        </p>
      ) : null}
      {inferredKind === "CF_PIVA_PARTICELLE" && (row.original.matches_count ?? 0) > 1 ? (
        <p className="mt-1 text-xs text-gray-500">Particelle trovate: {row.original.matches_count}</p>
      ) : null}
    </div>
  );
}

export function useBulkResultColumns(inferredKind: BulkInferredKind) {
  return useMemo<ColumnDef<CatAnagraficaBulkRowResult>[]>(
    () => [
      { header: "Riga", accessorKey: "row_index", cell: ({ row }) => <span className="text-sm text-gray-700">{row.original.row_index}</span> },
      {
        header: "Input",
        id: "input",
        cell: ({ row }) => renderBulkInputCell(row, inferredKind),
      },
      {
        header: "Esito",
        accessorKey: "esito",
        cell: ({ row }) => renderBulkEsitoCell(row),
      },
      { header: "Messaggio", accessorKey: "message", cell: ({ row }) => <span className="text-sm text-gray-700">{row.original.message}</span> },
      {
        header: "Dettaglio",
        id: "detail",
        cell: ({ row }) => renderBulkDetailCell(row, inferredKind),
      },
    ],
    [inferredKind],
  );
}
