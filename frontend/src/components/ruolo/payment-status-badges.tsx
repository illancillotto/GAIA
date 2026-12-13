import type { RuoloTributiPaymentStatus } from "@/types/ruolo";

export const PAYMENT_BADGES: Record<RuoloTributiPaymentStatus, { label: string; style: string }> = {
  unpaid: { label: "Non pagato", style: "bg-red-100 text-red-800" },
  partial: { label: "Pagato in parte", style: "bg-amber-100 text-amber-800" },
  paid: { label: "Pagato", style: "bg-emerald-100 text-emerald-800" },
  overpaid: { label: "Eccedenza", style: "bg-sky-100 text-sky-800" },
  to_review: { label: "Da verificare", style: "bg-gray-100 text-gray-700" },
};

const badgesByCode = new Map(Object.entries(PAYMENT_BADGES));

export function PaymentStatusBadges({ states }: { states: string | null }) {
  const badges = new Set((states ?? "").split(",").map(code => badgesByCode.get(code.trim()) ?? PAYMENT_BADGES.to_review));
  return <span role="group" aria-label="Stato pagamento" className="inline-flex flex-wrap gap-1">
    {Array.from(badges, badge => <span key={badge.label} className={`rounded-full px-2 py-0.5 text-xs font-semibold ${badge.style}`}>{badge.label}</span>)}
  </span>;
}
