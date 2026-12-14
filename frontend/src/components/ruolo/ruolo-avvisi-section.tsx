"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import {
  ModuleWorkspaceHero,
  ModuleWorkspaceMiniStat,
  ModuleWorkspaceNoticeCard,
} from "@/components/layout/module-workspace-hero";
import { DocumentIcon, FolderIcon } from "@/components/ui/icons";
import { getAvvisiBySubject, listTributiAvvisi } from "@/lib/ruolo-api";
import {
  buildRuoloAvvisoDigitalDeliveryLabel,
  buildRuoloAvvisoRegisteredMailLabel,
} from "@/lib/ruolo-avvisi-notifications";
import type {
  RuoloAvvisoListItemResponse,
  RuoloTributiAvvisoListItemResponse,
  RuoloTributiPaymentStatus,
} from "@/types/ruolo";

type Props = {
  subjectId: string;
  token: string;
};

type PaymentInfo = Pick<
  RuoloTributiAvvisoListItemResponse,
  "payment_status" | "paid_amount" | "saldo_amount" | "last_payment_at"
>;

type PaymentMap = Map<string, PaymentInfo>;

type PaymentFilter = "all" | "open" | "paid";

type AvvisiSummary = {
  paid: RuoloAvvisoListItemResponse[];
  open: RuoloAvvisoListItemResponse[];
  uncheckedCount: number;
  openAmount: number;
  paidAmount: number;
  totalAmount: number;
  registeredMailCount: number;
};

const PAYMENTS_PAGE_SIZE = 200;

const PAYMENT_STATUS_LABELS: Record<RuoloTributiPaymentStatus, string> = {
  unpaid: "Non pagato",
  partial: "Pagato in parte",
  paid: "Pagato",
  overpaid: "Pagato in eccedenza",
  to_review: "Da verificare",
};

const PAYMENT_STATUS_CLASSES: Record<RuoloTributiPaymentStatus, string> = {
  unpaid: "border-rose-200 bg-rose-50 text-rose-700",
  partial: "border-amber-200 bg-amber-50 text-amber-800",
  paid: "border-emerald-200 bg-emerald-50 text-emerald-700",
  overpaid: "border-sky-200 bg-sky-50 text-sky-800",
  to_review: "border-violet-200 bg-violet-50 text-violet-700",
};

const PAYMENT_STATUS_ACCENTS: Record<RuoloTributiPaymentStatus, string> = {
  unpaid: "before:bg-rose-400",
  partial: "before:bg-amber-400",
  paid: "before:bg-emerald-500",
  overpaid: "before:bg-sky-400",
  to_review: "before:bg-violet-400",
};

const FILTER_LABELS: Record<PaymentFilter, string> = {
  all: "Tutti",
  open: "Da pagare",
  paid: "Pagati",
};

const LINK_CLASS =
  "inline-flex shrink-0 items-center gap-2 rounded-xl border border-[#d6e5db] bg-white px-3 py-2 text-xs font-medium text-[#1D4E35] transition hover:bg-[#f3f8f5]";

function formatEuro(value: number | null | undefined): string {
  if (value == null) return "—";
  return new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" }).format(value);
}

function formatDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("it-IT", { day: "2-digit", month: "2-digit", year: "numeric" }).format(date);
}

function isPaid(payment: PaymentInfo | undefined): boolean {
  return payment?.payment_status === "paid" || payment?.payment_status === "overpaid";
}

function isOpen(payment: PaymentInfo | undefined): boolean {
  return payment?.payment_status === "unpaid" || payment?.payment_status === "partial";
}

function plural(count: number, singular: string, pluralForm: string): string {
  return count === 1 ? singular : pluralForm;
}

function sumBy(items: RuoloAvvisoListItemResponse[], pick: (avviso: RuoloAvvisoListItemResponse) => number | null | undefined): number {
  return items.reduce((sum, avviso) => sum + (pick(avviso) ?? 0), 0);
}

function summarizeAvvisi(avvisi: RuoloAvvisoListItemResponse[], payments: PaymentMap | null): AvvisiSummary {
  const paymentOf = (avviso: RuoloAvvisoListItemResponse) => payments?.get(avviso.id);
  const paid = avvisi.filter((avviso) => isPaid(paymentOf(avviso)));
  const open = avvisi.filter((avviso) => isOpen(paymentOf(avviso)));
  return {
    paid,
    open,
    uncheckedCount: avvisi.length - paid.length - open.length,
    openAmount: sumBy(open, (avviso) => paymentOf(avviso)?.saldo_amount),
    paidAmount: sumBy(avvisi, (avviso) => paymentOf(avviso)?.paid_amount),
    totalAmount: sumBy(avvisi, (avviso) => avviso.importo_totale_euro),
    registeredMailCount: avvisi.filter((avviso) => Boolean(avviso.registered_mail)).length,
  };
}

function residualAmount(payment: PaymentInfo | undefined): string {
  if (!payment) return "—";
  return formatEuro(isPaid(payment) ? 0 : payment.saldo_amount);
}

function PaymentBadge({ payment }: { payment: PaymentInfo | undefined }) {
  if (!payment) {
    return (
      <span className="rounded-full border border-dashed border-gray-300 px-2.5 py-1 text-xs font-medium text-gray-500">
        Pagamento non disponibile
      </span>
    );
  }
  return (
    <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${PAYMENT_STATUS_CLASSES[payment.payment_status]}`}>
      {PAYMENT_STATUS_LABELS[payment.payment_status]}
    </span>
  );
}

function AmountCell({ label, value, emphasis = false }: { label: string; value: string; emphasis?: boolean }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] uppercase tracking-[0.14em] text-gray-400">{label}</p>
      <p className={`mt-0.5 text-sm tabular-nums ${emphasis ? "font-semibold text-gray-900" : "font-medium text-gray-700"}`}>{value}</p>
    </div>
  );
}

function AvvisoHeading({ avviso, payment }: { avviso: RuoloAvvisoListItemResponse; payment: PaymentInfo | undefined }) {
  const lastPayment = formatDate(payment?.last_payment_at);
  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-base font-semibold text-gray-900">{avviso.anno_tributario}</p>
        <PaymentBadge payment={payment} />
        {avviso.subject_id ? null : <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700">Orfano</span>}
      </div>
      <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-gray-500">
        <span>CNC {avviso.codice_cnc}</span>
        {avviso.codice_utenza ? <span className="truncate">Utenza {avviso.codice_utenza}</span> : null}
        {lastPayment ? <span>Ultimo pagamento {lastPayment}</span> : null}
      </p>
      <p className="mt-1 truncate text-xs text-gray-500">{avviso.display_name ?? avviso.nominativo_raw ?? "Nominativo non disponibile"}</p>
    </div>
  );
}

function AvvisoNotifications({ avviso }: { avviso: RuoloAvvisoListItemResponse }) {
  const digitalDeliveryLabel = buildRuoloAvvisoDigitalDeliveryLabel(avviso);
  const registeredMailLabel = buildRuoloAvvisoRegisteredMailLabel(avviso);
  return (
    <div className="min-w-0 flex-1 space-y-1 text-xs leading-5" aria-label={`Notifiche ruolo ${avviso.codice_cnc}`}>
      {digitalDeliveryLabel ? <p className="text-sky-900">{digitalDeliveryLabel}</p> : null}
      {registeredMailLabel ? (
        <p className="text-amber-900">
          <span className="font-semibold">Associata al ruolo.</span> {registeredMailLabel}
        </p>
      ) : null}
      {!digitalDeliveryLabel && !registeredMailLabel ? <p className="text-gray-400">Nessuna PEC o raccomandata associata al ruolo.</p> : null}
    </div>
  );
}

function RuoloAvvisoCard({ avviso, payment }: { avviso: RuoloAvvisoListItemResponse; payment: PaymentInfo | undefined }) {
  const accent = payment ? PAYMENT_STATUS_ACCENTS[payment.payment_status] : "before:bg-gray-200";
  const detailHref = payment ? `/ruolo/tributi/${avviso.id}` : `/ruolo/avvisi/${avviso.id}`;
  return (
    <article
      aria-label={`Avviso ${avviso.anno_tributario} ${avviso.codice_cnc}`}
      className={`relative overflow-hidden rounded-2xl border border-[#e6ebe5] bg-white py-4 pl-5 pr-4 before:absolute before:inset-y-0 before:left-0 before:w-1.5 ${accent}`}
    >
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
        <AvvisoHeading avviso={avviso} payment={payment} />
        <div className="grid grid-cols-3 gap-4 sm:gap-6 lg:text-right">
          <AmountCell label="Totale" value={formatEuro(avviso.importo_totale_euro)} />
          <AmountCell label="Pagato" value={payment ? formatEuro(payment.paid_amount) : "—"} />
          <AmountCell label="Residuo" value={residualAmount(payment)} emphasis />
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-[#f0f3ef] pt-3">
        <AvvisoNotifications avviso={avviso} />
        <Link href={detailHref} className={LINK_CLASS}>
          <DocumentIcon className="h-3.5 w-3.5" />
          Apri dettaglio
        </Link>
      </div>
    </article>
  );
}

function PaymentNotice({ summary, total, hasPayments }: { summary: AvvisiSummary; total: number; hasPayments: boolean }) {
  if (!hasPayments) {
    return <ModuleWorkspaceNoticeCard compact title="Stato pagamenti non disponibile" description="Serve l'accesso alla sezione Tributi del Ruolo." tone="info" />;
  }
  const openCount = summary.open.length;
  if (openCount > 0) {
    const description = `${openCount} ${plural(openCount, "avviso aperto", "avvisi aperti")} su ${total}.`;
    return <ModuleWorkspaceNoticeCard compact title={`Da pagare: ${formatEuro(summary.openAmount)}`} description={description} tone="warning" />;
  }
  const unchecked = summary.uncheckedCount;
  const description =
    unchecked > 0
      ? `${unchecked} ${plural(unchecked, "avviso", "avvisi")} da verificare o senza dati di pagamento.`
      : "Tutti gli avvisi risultano pagati.";
  return <ModuleWorkspaceNoticeCard compact title="Nessun avviso da pagare" description={description} tone={unchecked > 0 ? "info" : "success"} />;
}

function PaymentStats({ summary, total, hasPayments }: { summary: AvvisiSummary; total: number; hasPayments: boolean }) {
  const unavailable = "Stato pagamenti non disponibile.";
  const openCount = summary.open.length;
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <ModuleWorkspaceMiniStat eyebrow="Avvisi" value={total} description={`Totale emesso ${formatEuro(summary.totalAmount)}.`} compact />
      <ModuleWorkspaceMiniStat
        eyebrow="Pagati"
        value={hasPayments ? summary.paid.length : "—"}
        description={hasPayments ? `Incassato ${formatEuro(summary.paidAmount)}.` : unavailable}
        tone="success"
        compact
      />
      <ModuleWorkspaceMiniStat
        eyebrow="Da pagare"
        value={hasPayments ? openCount : "—"}
        description={hasPayments ? `Residuo ${formatEuro(summary.openAmount)}.` : unavailable}
        tone={hasPayments && openCount > 0 ? "warning" : "default"}
        compact
      />
      <ModuleWorkspaceMiniStat eyebrow="Via raccomandata" value={summary.registeredMailCount} description="Con una raccomandata Poste Online associata." compact />
    </div>
  );
}

function PaymentFilterBar({
  value,
  counts,
  onChange,
}: {
  value: PaymentFilter;
  counts: Record<PaymentFilter, number>;
  onChange: (value: PaymentFilter) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Filtra avvisi per pagamento">
      {(Object.keys(FILTER_LABELS) as PaymentFilter[]).map((key) => (
        <button
          key={key}
          type="button"
          aria-pressed={value === key}
          onClick={() => onChange(key)}
          className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
            value === key ? "border-[#1D4E35] bg-[#1D4E35] text-white" : "border-[#d6e5db] bg-white text-[#1D4E35] hover:bg-[#f3f8f5]"
          }`}
        >
          {FILTER_LABELS[key]} ({counts[key]})
        </button>
      ))}
    </div>
  );
}

function AvvisiList({ avvisi, payments }: { avvisi: RuoloAvvisoListItemResponse[]; payments: PaymentMap | null }) {
  return (
    <div className="space-y-3">
      {avvisi.map((avviso) => <RuoloAvvisoCard avviso={avviso} payment={payments?.get(avviso.id)} key={avviso.id} />)}
      {avvisi.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-gray-200 bg-gray-50 px-4 py-6 text-center text-sm text-gray-500">Nessun avviso in questo filtro.</p>
      ) : null}
    </div>
  );
}

async function loadPayments(token: string, subjectId: string): Promise<PaymentMap | null> {
  try {
    const response = await listTributiAvvisi(token, { subject_id: subjectId, page_size: PAYMENTS_PAGE_SIZE });
    return new Map(response.items.map((item) => [item.id, item]));
  } catch {
    return null;
  }
}

async function loadSubjectAvvisi(token: string, subjectId: string) {
  const [avvisi, payments] = await Promise.all([getAvvisiBySubject(token, subjectId), loadPayments(token, subjectId)]);
  return { avvisi, payments };
}

export function RuoloAvvisiSection({ subjectId, token }: Props) {
  const [data, setData] = useState<{ avvisi: RuoloAvvisoListItemResponse[]; payments: PaymentMap | null } | null>(null);
  const [filter, setFilter] = useState<PaymentFilter>("all");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadSubjectAvvisi(token, subjectId)
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [subjectId, token]);

  if (loading || !data || data.avvisi.length === 0) return null;

  const { avvisi, payments } = data;
  const summary = summarizeAvvisi(avvisi, payments);
  const hasPayments = payments !== null;
  const visible = { all: avvisi, open: summary.open, paid: summary.paid }[filter];
  const counts = { all: avvisi.length, open: summary.open.length, paid: summary.paid.length };

  return (
    <section className="overflow-hidden rounded-[28px] border border-[#d9dfd6] bg-white shadow-panel">
      <div className="border-b border-[#edf1eb] p-5">
        <ModuleWorkspaceHero
          compact
          badge={
            <>
              <FolderIcon className="h-3.5 w-3.5" />
              Ruolo consortile
            </>
          }
          title="Avvisi di pagamento del soggetto"
          description="Per ogni annualità: importo, quanto è stato pagato, residuo e notifiche."
          actions={<PaymentNotice summary={summary} total={avvisi.length} hasPayments={hasPayments} />}
        />
      </div>
      <div className="space-y-4 p-5">
        <PaymentStats summary={summary} total={avvisi.length} hasPayments={hasPayments} />
        {hasPayments ? <PaymentFilterBar value={filter} counts={counts} onChange={setFilter} /> : null}
        <AvvisiList avvisi={visible} payments={payments} />
      </div>
    </section>
  );
}
