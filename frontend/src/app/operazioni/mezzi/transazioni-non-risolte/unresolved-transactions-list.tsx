import type { Dispatch, SetStateAction } from "react";

import type { PersistedUnresolvedRow } from "@/features/operazioni/api/client";
import { cn } from "@/lib/cn";

import { UnresolvedTransactionsTable } from "./unresolved-transactions-table";

export type UnresolvedStatusFilter = "pending" | "all";

const statusFilterTabs = [
  { value: "pending", label: "In attesa" },
  { value: "all", label: "Tutti" },
] as const;

type UnresolvedTransactionsListProps = {
  statusFilter: UnresolvedStatusFilter;
  onStatusFilterChange: Dispatch<SetStateAction<UnresolvedStatusFilter>>;
  loading: boolean;
  items: PersistedUnresolvedRow[];
  skipping: string | null;
  onResolve: (row: PersistedUnresolvedRow) => void;
  onSkip: (id: string) => Promise<void>;
  page: number;
  totalPages: number;
  total: number;
  onPageChange: Dispatch<SetStateAction<number>>;
};

export function UnresolvedTransactionsList({
  statusFilter,
  onStatusFilterChange,
  loading,
  items,
  skipping,
  onResolve,
  onSkip,
  page,
  totalPages,
  total,
  onPageChange,
}: UnresolvedTransactionsListProps) {
  return (
    <>
      {/* Filter tabs */}
      <div className="mb-4 flex gap-2">
        {statusFilterTabs.map(({ value, label }) => (
          <button
            key={value}
            onClick={() => { onStatusFilterChange(value); onPageChange(1); }}
            className={cn(
              "rounded-full px-3 py-1 text-xs font-semibold",
              statusFilter === value
                ? "bg-[#4a7c59] text-white"
                : "border border-[#d8dfd8] text-gray-600 hover:bg-gray-50",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="text-sm text-gray-500">Caricamento...</p>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#d8dfd8] bg-[#f8faf8] p-6 text-sm text-gray-500">
          {statusFilter === "pending" ? "Nessuna transazione in attesa." : "Nessuna transazione trovata."}
        </div>
      ) : (
        <div className="space-y-3">
          <UnresolvedTransactionsTable
            items={items}
            skipping={skipping}
            onResolve={onResolve}
            onSkip={onSkip}
          />

          {totalPages > 1 && (
            <div className="flex items-center justify-between gap-3 text-xs text-gray-500">
              <span>Pagina {page} di {totalPages} · {total} righe totali</span>
              <div className="flex gap-2">
                <button
                  disabled={page <= 1}
                  onClick={() => onPageChange((p) => p - 1)}
                  className="rounded-full border border-[#e4e8e2] px-3 py-1 disabled:opacity-40 hover:bg-gray-50"
                >← Prec</button>
                <button
                  disabled={page >= totalPages}
                  onClick={() => onPageChange((p) => p + 1)}
                  className="rounded-full border border-[#e4e8e2] px-3 py-1 disabled:opacity-40 hover:bg-gray-50"
                >Succ →</button>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}
