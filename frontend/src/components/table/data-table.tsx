"use client";

import {
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  type SortingState,
  useReactTable,
} from "@tanstack/react-table";
import { useState } from "react";

import { EmptyState } from "@/components/ui/empty-state";
import { SearchIcon } from "@/components/ui/icons";
import { DataTableHead } from "@/components/table/data-table-head";
import { Pagination } from "@/components/table/pagination";

type DataTableProps<TData> = {
  data: TData[];
  columns: ColumnDef<TData>[];
  emptyTitle?: string;
  emptyDescription?: string;
  initialPageSize?: number;
  onRowClick?: (row: TData) => void;
  initialSorting?: SortingState;
  pagination?: {
    pageIndex: number;
    pageCount: number;
    canPreviousPage: boolean;
    canNextPage: boolean;
    onPreviousPage: () => void;
    onNextPage: () => void;
  };
  disableSorting?: boolean;
};

export function DataTable<TData extends object>({
  data,
  columns,
  emptyTitle = "Nessun risultato",
  emptyDescription = "Nessun record disponibile per i filtri attivi.",
  initialPageSize = 10,
  onRowClick,
  initialSorting = [],
  pagination,
  disableSorting = false,
}: DataTableProps<TData>) {
  const [sorting, setSorting] = useState<SortingState>(initialSorting);
  const usesExternalPagination = Boolean(pagination);

  const table = useReactTable({
    data,
    columns,
    state: {
      sorting,
    },
    onSortingChange: setSorting,
    initialState: {
      pagination: {
        pageIndex: 0,
        pageSize: initialPageSize,
      },
    },
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    ...(usesExternalPagination ? {} : { getPaginationRowModel: getPaginationRowModel() }),
  });

  const rows = table.getRowModel().rows;
  const paginationProps = pagination ?? {
    pageIndex: table.getState().pagination.pageIndex,
    pageCount: table.getPageCount(),
    canPreviousPage: table.getCanPreviousPage(),
    canNextPage: table.getCanNextPage(),
    onPreviousPage: () => table.previousPage(),
    onNextPage: () => table.nextPage(),
  };

  return (
    <div className="overflow-hidden rounded-xl border border-gray-100 bg-white">
      {rows.length === 0 ? (
        <div className="p-5">
          <EmptyState
            icon={SearchIcon}
            title={emptyTitle}
            description={emptyDescription}
          />
        </div>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="data-table">
              <DataTableHead headerGroups={table.getHeaderGroups()} disableSorting={disableSorting} />
              <tbody>
                {rows.map((row) => (
                  <tr
                    key={row.id}
                    className={onRowClick ? "cursor-pointer transition hover:bg-gray-50 focus-within:bg-gray-50" : undefined}
                    onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                  >
                    {row.getVisibleCells().map((cell) => (
                      <td key={cell.id}>
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination {...paginationProps} />
        </>
      )}
    </div>
  );
}
