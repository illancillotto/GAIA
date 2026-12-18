import type { Dispatch, SetStateAction } from "react";

export type PaymentStatusFilterState = [string, Dispatch<SetStateAction<string>>];

const PAYMENT_STATUS_SHORTCUTS: Array<{ value: string; label: string }> = [
  { value: "", label: "Tutti gli stati" },
  { value: "unpaid", label: "Non pagati" },
  { value: "partial", label: "Pagamenti parziali" },
  { value: "paid", label: "Pagati" },
  { value: "overpaid", label: "Eccedenza" },
  { value: "to_review", label: "Da verificare" },
];

type TributiPaymentFiltersProps = {
  openOnly: boolean;
  onOpenOnlyChange: (openOnly: boolean) => void;
  paymentStatusFilter: PaymentStatusFilterState;
};

function StatusButton({ label, selected, onSelect }: { label: string; selected: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={`rounded-full border px-4 py-2 text-sm font-semibold transition ${
        selected
          ? "border-[#1D4E35] bg-[#1D4E35] text-white shadow-sm"
          : "border-[#d8dfd3] bg-white text-gray-700 hover:border-[#8CB39D] hover:bg-[#f4faf6]"
      }`}
    >
      {label}
    </button>
  );
}

function OpenOnlyToggle({ checked, onToggle }: { checked: boolean; onToggle: (checked: boolean) => void }) {
  return (
    <div className="grid gap-1">
      <label className="flex items-center gap-2 rounded-xl border border-[#e3e9e0] bg-[#fbfcfb] px-4 py-3 text-sm text-gray-700">
        <input type="checkbox" checked={checked} onChange={(event) => onToggle(event.target.checked)} aria-describedby="tributi-saldo-hint" />
        Solo non pagati (anche parziali)
      </label>
      <span id="tributi-saldo-hint" className="text-xs text-gray-500">
        Esclude i saldati; restano visibili le posizioni con saldo da verificare.
      </span>
    </div>
  );
}

function StatusGroup({ status, onSelect }: { status: string; onSelect: (status: string) => void }) {
  return (
    <div role="group" aria-label="Stato pagamento" className="flex flex-wrap gap-2 pb-5">
      {PAYMENT_STATUS_SHORTCUTS.map((shortcut) => (
        <StatusButton
          key={shortcut.value || "all"}
          label={shortcut.label}
          selected={status === shortcut.value}
          onSelect={() => onSelect(shortcut.value)}
        />
      ))}
    </div>
  );
}

export function TributiPaymentFilters({ openOnly, onOpenOnlyChange, paymentStatusFilter }: TributiPaymentFiltersProps) {
  const [paymentStatus, onPaymentStatusChange] = paymentStatusFilter;
  function toggleOpenOnly(checked: boolean) {
    onOpenOnlyChange(checked);
    if (checked && !isOutstandingStatus(paymentStatus)) onPaymentStatusChange("");
  }
  function selectStatus(status: string) {
    onPaymentStatusChange(status);
    onOpenOnlyChange(openOnly && !isSettledStatus(status));
  }
  return (
    <>
      <OpenOnlyToggle checked={openOnly} onToggle={toggleOpenOnly} />
      <StatusGroup status={paymentStatus} onSelect={selectStatus} />
    </>
  );
}

/** Un solo filtro per lo stato: chi sceglie i pagati non deve trovarli nascosti dalla casella. */
function isSettledStatus(paymentStatus: string): boolean {
  return paymentStatus !== "" && !isOutstandingStatus(paymentStatus);
}

function isOutstandingStatus(paymentStatus: string): boolean {
  return paymentStatus === "unpaid" || paymentStatus === "partial";
}
