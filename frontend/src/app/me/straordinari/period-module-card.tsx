import type { ChangeEvent, ComponentProps } from "react";

import { EmptyState } from "@/components/ui/empty-state";
import { DocumentIcon } from "@/components/ui/icons";
import type { MeStraordinariPeriodPreviewResponse } from "@/lib/me-straordinari-api";

import { DraftItemsPanel } from "./draft-items-panel";
import type { DraftItem } from "./draft-items-panel";

function formatMonthLabel(value: string): string {
  return new Intl.DateTimeFormat("it-IT", { month: "long", year: "numeric" }).format(new Date(`${value}T00:00:00`));
}

type PeriodActionsProps = {
  isDownloading: "xlsx" | "pdf" | null;
  isLoading: boolean;
  monthOptions: string[];
  onDownload: (format: "xlsx" | "pdf") => void;
  onMonthChange: (value: string) => void;
  selectedItemsCount: number;
  selectedMonth: string;
};

function PeriodActions({
  isDownloading,
  isLoading,
  monthOptions,
  onDownload,
  onMonthChange,
  selectedItemsCount,
  selectedMonth,
}: PeriodActionsProps) {
  const downloadsDisabled = isLoading || isDownloading != null || selectedItemsCount === 0;
  function handleMonthSelect(event: ChangeEvent<HTMLSelectElement>) {
    onMonthChange(event.target.value);
  }
  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="min-w-[220px] text-sm font-medium text-gray-700">
        Mese di riferimento
        <select className="form-control mt-1" value={selectedMonth} disabled={isLoading} onChange={handleMonthSelect}>
          {monthOptions.map((month) => (
            <option key={month} value={month}>
              {formatMonthLabel(month)}
            </option>
          ))}
        </select>
      </label>
      <button className="btn-secondary" type="button" onClick={() => onDownload("xlsx")} disabled={downloadsDisabled}>
        {isDownloading === "xlsx" ? "Genero Excel..." : "Scarica Excel"}
      </button>
      <button className="btn-primary" type="button" onClick={() => onDownload("pdf")} disabled={downloadsDisabled}>
        {isDownloading === "pdf" ? "Genero PDF..." : "Scarica PDF"}
      </button>
    </div>
  );
}

export function PeriodModuleHeader({ preview, ...actionProps }: PeriodActionsProps & { preview: MeStraordinariPeriodPreviewResponse | null }) {
  return (
    <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
      <div>
        <p className="section-kicker">Periodo modulo</p>
        {preview ? (
          <>
            <h3 className="mt-1 text-xl font-semibold text-gray-900">{formatMonthLabel(preview.period_start)}</h3>
            <p className="mt-1 text-sm text-gray-500">
              {preview.collaborator.name} · matricola {preview.collaborator.employee_code}
            </p>
          </>
        ) : (
          <h3 className="mt-1 text-xl font-semibold text-gray-900">Caricamento</h3>
        )}
      </div>
      <PeriodActions {...actionProps} />
    </div>
  );
}

type PeriodModuleContentProps = ComponentProps<typeof DraftItemsPanel> & {
  draftItems: DraftItem[];
  isLoading: boolean;
  selectedMonth: string;
};

export function PeriodModuleContent({ draftItems, isLoading, selectedMonth, ...panelProps }: PeriodModuleContentProps) {
  return (
    <>
      {isLoading ? (
        <p className="mt-6 text-sm text-gray-500">Caricamento giornate con straordinario...</p>
      ) : draftItems.length === 0 ? (
        <div className="mt-6">
          <EmptyState icon={DocumentIcon} title={`Nessuno straordinario per ${formatMonthLabel(selectedMonth)}`} description="Non risultano giornate candidate per compilare il modulo." />
        </div>
      ) : (
        <DraftItemsPanel {...panelProps} />
      )}
    </>
  );
}
