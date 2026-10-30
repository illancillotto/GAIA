import type { Dispatch, SetStateAction } from "react";

import { EmptyState } from "@/components/ui/empty-state";
import { DocumentIcon } from "@/components/ui/icons";
import type { PresenzeStraordinariPreviewResponse } from "@/types/api";

import { ExportSpinner, formatMonthLabel } from "./export-job-card";

export type StraordinariDraftItem = {
  recordId: string;
  workDate: string;
  startTime: string | null;
  endTime: string | null;
  durationLabel: string;
  motivation: string;
};

type StraordinariMotivationsModalProps = {
  monthValue: string;
  isLoading: boolean;
  isSubmitting: boolean;
  preview: PresenzeStraordinariPreviewResponse | null;
  draftItems: StraordinariDraftItem[];
  onDraftItemsChange: Dispatch<SetStateAction<StraordinariDraftItem[]>>;
  onClose: () => void;
  onSubmit: () => void;
};

type StraordinariDraftItemCardProps = {
  item: StraordinariDraftItem;
  onDraftItemsChange: Dispatch<SetStateAction<StraordinariDraftItem[]>>;
};

function StraordinariDraftItemCard({ item, onDraftItemsChange }: StraordinariDraftItemCardProps) {
  return (
    <article className="rounded-2xl border border-gray-100 bg-gray-50 px-4 py-4">
      <div className="grid gap-4 lg:grid-cols-[220px_170px_minmax(0,1fr)]">
        <div>
          <p className="text-xs uppercase tracking-[0.16em] text-gray-400">Giornata</p>
          <p className="mt-2 text-sm font-semibold text-gray-900">{item.workDate}</p>
        </div>
        <div>
          <p className="text-xs uppercase tracking-[0.16em] text-gray-400">Fascia e durata</p>
          <p className="mt-2 text-sm font-semibold text-gray-900">
            {(item.startTime && item.endTime) ? `${item.startTime} - ${item.endTime}` : "Orario da verificare"}
          </p>
          <p className="mt-1 text-xs text-gray-500">{item.durationLabel}</p>
        </div>
        <label className="block text-sm font-medium text-gray-700">
          Motivazione
          <input
            className="form-control mt-1"
            value={item.motivation}
            onChange={(event) =>
              onDraftItemsChange((current) =>
                current.map((draft) => (draft.recordId === item.recordId ? { ...draft, motivation: event.target.value } : draft)),
              )
            }
            placeholder="Compila la motivazione della giornata"
          />
        </label>
      </div>
    </article>
  );
}

export function StraordinariMotivationsModal({
  monthValue,
  isLoading,
  isSubmitting,
  preview,
  draftItems,
  onDraftItemsChange,
  onClose,
  onSubmit,
}: StraordinariMotivationsModalProps) {
  return (
    <div className="fixed inset-0 z-[75] flex items-center justify-center bg-black/45 px-4 py-6 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-[28px] border border-gray-200 bg-white shadow-[0_30px_90px_rgba(15,23,42,0.24)]">
        <div className="flex items-start justify-between gap-4 border-b border-gray-100 px-6 py-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#1D4E35]">Motivazioni straordinari</p>
            <h2 className="mt-2 text-2xl font-semibold text-gray-900">{formatMonthLabel(monthValue)}</h2>
            <p className="mt-1 text-sm text-gray-500">
              Compila la motivazione per ogni giornata proposta prima di avviare la generazione del file Excel.
            </p>
          </div>
          <button className="btn-secondary" type="button" onClick={onClose} disabled={isSubmitting}>
            Chiudi
          </button>
        </div>
        <div className="overflow-y-auto px-6 py-6">
          {isLoading ? (
            <p className="text-sm text-gray-500">Caricamento giornate candidate...</p>
          ) : preview == null || draftItems.length === 0 ? (
            <EmptyState
              icon={DocumentIcon}
              title="Nessuna giornata candidata"
              description="Nel mese precedente non risultano giornate con extra effettivo da esportare nel modulo straordinari."
            />
          ) : (
            <div className="space-y-4">
              <div className="rounded-2xl border border-gray-100 bg-gray-50 px-4 py-4">
                <p className="text-sm font-semibold text-gray-900">{preview.collaborator.name}</p>
                <p className="mt-1 text-sm text-gray-500">
                  {preview.collaborator.employee_code} · {draftItems.length} giornate candidate
                </p>
              </div>
              <div className="space-y-3">
                {draftItems.map((item) => (
                  <StraordinariDraftItemCard key={item.recordId} item={item} onDraftItemsChange={onDraftItemsChange} />
                ))}
              </div>
            </div>
          )}
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-gray-100 px-6 py-5">
          <p className="text-sm text-gray-500">Il file verra generato come job asincrono e restera scaricabile nello storico.</p>
          <button
            className="btn-primary"
            type="button"
            onClick={onSubmit}
            disabled={isSubmitting || draftItems.length === 0}
          >
            {isSubmitting ? <ExportSpinner label="Generazione..." /> : "Genera file straordinari"}
          </button>
        </div>
      </div>
    </div>
  );
}
