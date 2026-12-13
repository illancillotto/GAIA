import type { ComponentType, ReactNode, SVGProps } from "react";

import { OperazioniCollectionPanel, OperazioniList } from "@/components/operazioni/collection-layout";
import { EmptyState } from "@/components/ui/empty-state";

export function PersonalListPanel<T>({
  title,
  description,
  loadingLabel,
  emptyTitle,
  filteredEmptyDescription,
  emptyDescription,
  icon,
  items,
  isLoading,
  isFiltered,
  renderItem,
}: {
  title: string;
  description: string;
  loadingLabel: string;
  emptyTitle: string;
  filteredEmptyDescription: string;
  emptyDescription: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  items: T[];
  isLoading: boolean;
  isFiltered: boolean;
  renderItem: (item: T) => ReactNode;
}) {
  return (
    <OperazioniCollectionPanel title={title} description={description} count={items.length}>
      {isLoading ? (
        <p className="text-sm text-gray-500">{loadingLabel}</p>
      ) : items.length === 0 ? (
        <EmptyState icon={icon} title={emptyTitle} description={isFiltered ? filteredEmptyDescription : emptyDescription} />
      ) : (
        <OperazioniList>{items.map(renderItem)}</OperazioniList>
      )}
    </OperazioniCollectionPanel>
  );
}
