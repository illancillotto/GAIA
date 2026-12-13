import { cn } from "@/lib/cn";

type UnmatchedFuelCard = {
  pan: string;
  codice: string | null;
  sigla: string | null;
  driver: string | null;
};

type FuelCardsUnmatchedCardButtonProps = {
  card: UnmatchedFuelCard;
  isSelected: boolean;
  onSelect: () => void;
};

export function FuelCardsUnmatchedCardButton({ card, isSelected, onSelect }: FuelCardsUnmatchedCardButtonProps) {
  return (
    <button
      type="button"
      className={cn(
        "w-full rounded-[24px] border px-4 py-4 text-left transition",
        isSelected
          ? "border-[#1D4E35]/30 bg-[#edf5f0]"
          : "border-[#e6ebe5] bg-[linear-gradient(180deg,_#ffffff,_#fbfcfa)] hover:-translate-y-0.5 hover:border-[#c9d6cd] hover:shadow-sm",
      )}
      onClick={onSelect}
    >
      <p className="text-sm font-semibold text-gray-900">PAN {card.pan}</p>
      <p className="mt-1 truncate text-xs text-gray-500">
        Driver: {card.driver || "—"}
        {card.codice ? ` · Codice ${card.codice}` : ""}
        {card.sigla ? ` · ${card.sigla}` : ""}
      </p>
    </button>
  );
}
