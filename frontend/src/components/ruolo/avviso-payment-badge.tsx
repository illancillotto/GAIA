import { PAYMENT_BADGES } from "@/components/ruolo/payment-status-badges";
import type { RuoloAvvisoPaymentSummary } from "@/types/ruolo";

const OPEN_STATES = new Set(["unpaid", "partial"]);

function formatEuro(value: number): string {
  return new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" }).format(value);
}

export function AvvisoPaymentBadge({ payment }: { payment: RuoloAvvisoPaymentSummary | null | undefined }) {
  if (!payment) return null;
  const badge = PAYMENT_BADGES[payment.payment_status] ?? PAYMENT_BADGES.to_review;
  const residuo = OPEN_STATES.has(payment.payment_status) && payment.saldo_amount != null
    ? `Residuo ${formatEuro(payment.saldo_amount)}`
    : null;
  return (
    <span className="flex flex-col items-end gap-1">
      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${badge.style}`}>{badge.label}</span>
      {residuo ? <span className="text-xs text-gray-500">{residuo}</span> : null}
    </span>
  );
}

export function AvvisoTotalCell({ amount, payment }: { amount: number | null; payment: RuoloAvvisoPaymentSummary | null | undefined }) {
  return (
    <div className="text-right">
      <p className="text-xs uppercase tracking-[0.16em] text-gray-400">Totale €</p>
      <p className="mt-1 text-sm font-semibold text-gray-900">{amount == null ? "—" : formatEuro(amount)}</p>
      <div className="mt-2">
        <AvvisoPaymentBadge payment={payment} />
      </div>
    </div>
  );
}
