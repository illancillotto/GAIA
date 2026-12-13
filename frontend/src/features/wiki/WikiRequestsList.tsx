"use client";

import { EmptyState } from "@/components/ui/empty-state";
import { SearchIcon } from "@/components/ui/icons";
import type { WikiRequest } from "@/types/api";

import { type WikiRequestsListItemFormatters, WikiRequestsListItem } from "./WikiRequestsListItem";

type WikiRequestsListProps = WikiRequestsListItemFormatters & {
  filteredItems: WikiRequest[];
  loading: boolean;
  selectedId: string | null;
  onSelect: (requestId: string) => void;
};

export function WikiRequestsList({ filteredItems, loading, ...itemProps }: WikiRequestsListProps) {
  return (
    <article className="rounded-[32px] border border-[#d9dfd4] bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between gap-3 border-b border-gray-100 pb-4">
        <div>
          <p className="text-sm font-semibold text-gray-900">Coda richieste</p>
          <p className="text-xs text-gray-500">{filteredItems.length} elementi nel filtro corrente.</p>
        </div>
        <div className="rounded-full border border-[#dce5dd] bg-[#f7faf7] px-3 py-1 text-xs font-medium text-[#315744]">
          Scansione rapida
        </div>
      </div>
      <div className="mt-4 space-y-3">
        {loading ? (
          <p className="text-sm text-gray-500">Caricamento richieste...</p>
        ) : filteredItems.length === 0 ? (
          <EmptyState icon={SearchIcon} title="Nessuna richiesta trovata" description="Prova a modificare i filtri o la ricerca." />
        ) : (
          filteredItems.map((item) => <WikiRequestsListItem key={item.id} item={item} {...itemProps} />)
        )}
      </div>
    </article>
  );
}
