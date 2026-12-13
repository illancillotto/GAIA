import { useMemo } from "react";
import type { ColumnDef } from "@tanstack/react-table";

import { Badge } from "@/components/ui/badge";

import { contractBadgeVariant, type CollaboratorRow } from "./collaboratori-format";

export function usePresenzeCollaboratoriColumns() {
  const columns = useMemo<ColumnDef<CollaboratorRow>[]>(
    () => [
      { header: "Matricola", accessorKey: "employeeCode" },
      { header: "Codice giornaliere", accessorKey: "internalCode" },
      { header: "Nome", accessorKey: "name" },
      {
        header: "Contratto / gruppo",
        accessorKey: "contractSummary",
        cell: ({ row }) => (
          <Badge
            variant={contractBadgeVariant(row.original.contractKind, row.original.operaiGroupCode)}
            className="rounded-lg"
          >
            {row.original.contractSummary}
          </Badge>
        ),
      },
      { header: "Nascita", accessorKey: "birthDate" },
      {
        header: "Stato",
        accessorKey: "active",
        cell: ({ row }) => <Badge variant={row.original.active ? "success" : "warning"}>{row.original.active ? "Attivo" : "Inattivo"}</Badge>,
      },
      { header: "Ultimo sync", accessorKey: "lastSeen" },
      { header: "Giornaliere mese", accessorKey: "dailyRows" },
      { header: "Ordinarie", accessorKey: "ordinaryHours" },
      { header: "Extra", accessorKey: "extraHours" },
      {
        header: "Mapping",
        accessorKey: "mapped",
        cell: ({ row }) => <Badge variant={row.original.mapped ? "success" : "warning"}>{row.original.mapped ? "Mappato" : "Da mappare"}</Badge>,
      },
      {
        header: "Suggerito",
        accessorKey: "suggestedUserLabel",
        cell: ({ row }) =>
          row.original.suggestionConfidence === "none" ? (
            <span className="text-sm text-gray-400">Nessuno</span>
          ) : row.original.suggestionConfidence === "conflict" ? (
            <Badge variant="warning">Conflitto bloccato</Badge>
          ) : (
            <div className="space-y-1">
              <p className="text-sm font-medium text-gray-900">{row.original.suggestedUserLabel}</p>
              <Badge variant={row.original.suggestionConfidence === "high" ? "success" : row.original.suggestionConfidence === "medium" ? "warning" : "neutral"}>
                {row.original.suggestionConfidence === "high" ? "Alta" : row.original.suggestionConfidence === "medium" ? "Media" : "Bassa"}
              </Badge>
            </div>
          ),
      },
      { header: "Utente GAIA", accessorKey: "mappedUser" },
    ],
    [],
  );

  return columns;
}
