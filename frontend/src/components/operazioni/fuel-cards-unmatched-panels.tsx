import type { Dispatch, SetStateAction } from "react";

import { FuelCardsUnmatchedCardButton } from "@/components/operazioni/fuel-cards-unmatched-card-button";
import type { FuelCardItem } from "@/components/operazioni/use-fuel-cards-unmatched-state";

type FuelCardsUnmatchedListProps = {
  total: number;
  loadData: () => Promise<void>;
  isLoading: boolean;
  error: string | null;
  items: FuelCardItem[];
  selected: FuelCardItem | null;
  setSelected: Dispatch<SetStateAction<FuelCardItem | null>>;
};

export function FuelCardsUnmatchedList({
  total,
  loadData,
  isLoading,
  error,
  items,
  selected,
  setSelected,
}: FuelCardsUnmatchedListProps) {
  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="text-sm text-gray-600">
          Totale non matchate: <span className="font-semibold text-gray-900">{total}</span>
        </p>
        <button className="btn-secondary" type="button" onClick={() => void loadData()} disabled={isLoading}>
          Aggiorna
        </button>
      </div>

      {error ? (
        <div className="mb-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
      ) : null}

      {isLoading ? (
        <p className="text-sm text-gray-500">Caricamento in corso.</p>
      ) : items.length === 0 ? (
        <div className="rounded-[24px] border border-[#d9dfd6] bg-[#fbfcfa] px-4 py-4 text-sm text-gray-600">
          Nessuna carta da matchare.
        </div>
      ) : (
        <div className="max-h-[28rem] overflow-y-auto pr-1">
          <div className="space-y-3">
            {items.map((card) => (
              <FuelCardsUnmatchedCardButton
                key={card.id}
                card={card}
                isSelected={selected?.id === card.id}
                onSelect={() => setSelected(card)}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

type FuelCardsAssignmentPanelProps = {
  selected: FuelCardItem | null;
  operatorSearch: string;
  setOperatorSearch: Dispatch<SetStateAction<string>>;
  selectedOperatorId: string;
  setSelectedOperatorId: Dispatch<SetStateAction<string>>;
  operatorOptions: { value: string; label: string }[];
  suggestedOperator: { id: string; label: string } | null;
  note: string;
  setNote: Dispatch<SetStateAction<string>>;
  handleAssign: () => Promise<void>;
  handleIgnore: () => Promise<void>;
  isSaving: boolean;
};

export function FuelCardsAssignmentPanel({
  selected,
  operatorSearch,
  setOperatorSearch,
  selectedOperatorId,
  setSelectedOperatorId,
  operatorOptions,
  suggestedOperator,
  note,
  setNote,
  handleAssign,
  handleIgnore,
  isSaving,
}: FuelCardsAssignmentPanelProps) {
  return (
    <div className="rounded-[28px] border border-[#d9dfd6] bg-[#fbfcfa] p-5">
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#5f6d61]">Assegnazione</p>
      {selected ? (
        <div className="mt-3 space-y-3">
          <div className="rounded-2xl border border-[#e4e8e2] bg-white px-4 py-3">
            <p className="text-xs uppercase tracking-[0.18em] text-gray-500">Carta selezionata</p>
            <p className="mt-2 text-sm font-semibold text-gray-900">PAN {selected.pan}</p>
            <p className="mt-1 text-xs text-gray-500">Driver: {selected.driver || "—"}</p>
          </div>

          <label className="block">
            <span className="label-caption">Operatore</span>
            <input
              className="form-control mt-2"
              value={operatorSearch}
              onChange={(e) => setOperatorSearch(e.target.value)}
              placeholder="Cerca operatore..."
            />
            <select
              className="form-control mt-2"
              value={selectedOperatorId}
              onChange={(e) => setSelectedOperatorId(e.target.value)}
            >
              <option value="">Seleziona operatore…</option>
              {operatorOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            {suggestedOperator ? (
              <p className="mt-2 text-xs text-gray-500">
                Suggerimento: <span className="font-medium text-gray-700">{suggestedOperator.label}</span>
              </p>
            ) : null}
          </label>

          <label className="block">
            <span className="label-caption">Nota (opzionale)</span>
            <input className="form-control mt-2" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Es. correzione manuale driver" />
          </label>

          <button className="btn-primary w-full" type="button" onClick={() => void handleAssign()} disabled={isSaving}>
            {isSaving ? "Salvataggio..." : "Assegna carta"}
          </button>
          <button className="btn-secondary w-full" type="button" onClick={() => void handleIgnore()} disabled={isSaving}>
            Segna driver come ignorato
          </button>
        </div>
      ) : (
        <p className="mt-3 text-sm text-gray-600">Seleziona una carta a sinistra per assegnarla manualmente.</p>
      )}
    </div>
  );
}
