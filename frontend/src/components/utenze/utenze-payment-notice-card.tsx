import Link from "next/link";

import { DocumentIcon } from "@/components/ui/icons";
import { buildNoticeResidualNotes, extractNoticeDetailFields, extractNoticeRateDetails } from "@/lib/utenze-payment-notice-detail";
import type { NoticeRateDetail } from "@/lib/utenze-payment-notice-detail";
import { getPaymentNoticeStatus, parseNoticeAmount } from "@/lib/utenze-payment-notices-summary";
import type { PaymentNoticeStatus } from "@/lib/utenze-payment-notices-summary";
import type { AnagraficaPaymentNotice } from "@/types/api";

const NOTICE_PAYMENT_BADGES: Record<PaymentNoticeStatus, { label: string; className: string }> = {
  paid: { label: "Pagato", className: "bg-emerald-50 text-emerald-700" },
  partial: { label: "Parziale", className: "bg-amber-50 text-amber-800" },
  unpaid: { label: "Non pagato", className: "bg-rose-50 text-rose-700" },
};

const NOTICE_CARD_LAYOUTS = {
  compact: { padding: "px-4 py-3", spacing: "mt-3" },
  full: { padding: "px-4 py-4", spacing: "mt-4" },
};

const NOTICE_LINK_CLASS_NAME =
  "inline-flex items-center gap-2 rounded-xl border border-[#d6e5db] bg-white px-3 py-2 text-xs font-medium text-[#1D4E35] transition hover:bg-[#f3f8f5]";

export function formatMoney(value: string | null | undefined): string {
  if (!value) return "—";
  const normalized = parseNoticeAmount(value);
  if (normalized == null || Number.isNaN(normalized)) return value;
  return new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" }).format(normalized);
}

function formatMoneyNumber(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return "—";
  return new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" }).format(value);
}

type RateizationInsight = {
  issuedAmount: number | null;
  rateizedAmount: number;
  paidAmount: number | null;
  residualAmount: number | null;
  feeAmount: number | null;
};

function buildRateizationInsight(notice: AnagraficaPaymentNotice): RateizationInsight | null {
  const rateizedAmount = parseNoticeAmount(notice.importo_rateizzato);
  if (rateizedAmount == null || rateizedAmount <= 0) {
    return null;
  }
  const issuedAmount = parseNoticeAmount(notice.importo_carico);
  const paidAmount = parseNoticeAmount(notice.importo_riscosso);
  const residualAmount = parseNoticeAmount(notice.importo_residuo);
  const feeAmount = issuedAmount == null ? null : Math.max(rateizedAmount - issuedAmount, 0);
  return {
    issuedAmount,
    rateizedAmount,
    paidAmount: paidAmount == null ? null : Math.abs(paidAmount),
    residualAmount: residualAmount == null ? null : Math.abs(residualAmount),
    feeAmount,
  };
}

function NoticeCardHeader({ notice }: { notice: AnagraficaPaymentNotice }) {
  const noticePaymentBadge = NOTICE_PAYMENT_BADGES[getPaymentNoticeStatus(notice)];
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <p className="truncate text-sm font-semibold text-gray-900">Avviso {notice.source_notice_id}</p>
          {notice.anno ? <span className="rounded-full bg-[#eef3ec] px-2.5 py-1 text-xs font-medium text-[#1D4E35]">Anno {notice.anno}</span> : null}
          {notice.stato_label ? <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-700">{notice.stato_label}</span> : null}
          <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${noticePaymentBadge.className}`}>
            {noticePaymentBadge.label}
          </span>
        </div>
        <p className="mt-1 truncate text-xs leading-5 text-gray-500">
          {notice.display_name ?? "Intestatario non disponibile"}{notice.data_scadenza ? ` · scadenza ${notice.data_scadenza}` : ""}
        </p>
        {notice.lista_descrizione ? <p className="mt-1 truncate text-xs text-gray-400">Lista {notice.lista_id ?? "—"} · {notice.lista_descrizione}</p> : null}
      </div>
      <div className="text-right">
        <p className="text-xs uppercase tracking-[0.16em] text-gray-400">Residuo €</p>
        <p className="mt-1 text-sm font-semibold text-gray-900">{formatMoney(notice.importo_residuo)}</p>
      </div>
    </div>
  );
}

function NoticeRateizationPanel({ insight, spacing }: { insight: RateizationInsight; spacing: string }) {
  return (
    <div className={`${spacing} rounded-2xl border border-amber-200 bg-amber-50/70 p-3`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-amber-800">Rateizzazione inCASS</p>
          <p className="mt-1 text-xs leading-5 text-amber-900">
            GAIA usa il totale emesso rateizzato da inCASS e il versato dell&apos;utenza per leggere il saldo.
          </p>
        </div>
        <span className="rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-amber-900">
          Costo rateizzazione {formatMoneyNumber(insight.feeAmount)}
        </span>
      </div>
      <div className="mt-3 grid gap-2 text-xs md:grid-cols-4">
        <div className="rounded-xl bg-white px-3 py-2"><span className="text-gray-500">Emesso inCASS</span><p className="mt-1 font-semibold text-gray-900">{formatMoneyNumber(insight.issuedAmount)}</p></div>
        <div className="rounded-xl bg-white px-3 py-2"><span className="text-gray-500">Totale rateizzato</span><p className="mt-1 font-semibold text-gray-900">{formatMoneyNumber(insight.rateizedAmount)}</p></div>
        <div className="rounded-xl bg-white px-3 py-2"><span className="text-gray-500">Versato utenza</span><p className="mt-1 font-semibold text-gray-900">{formatMoneyNumber(insight.paidAmount)}</p></div>
        <div className="rounded-xl bg-white px-3 py-2"><span className="text-gray-500">Residuo inCASS</span><p className="mt-1 font-semibold text-gray-900">{formatMoneyNumber(insight.residualAmount)}</p></div>
      </div>
    </div>
  );
}

function NoticeLinksRow({ notice, spacing }: { notice: AnagraficaPaymentNotice; spacing: string }) {
  return (
    <div className={`${spacing} flex flex-wrap items-center justify-between gap-3`}>
      <div className="flex flex-wrap gap-2">
        {notice.detail_url ? (
          <Link href={notice.detail_url} target="_blank" className={NOTICE_LINK_CLASS_NAME}>
            <DocumentIcon className="h-3.5 w-3.5" />
            Apri dettaglio
          </Link>
        ) : null}
        {notice.pdf_links.map((pdf) => (
          <Link key={`${notice.id}-${pdf.url}`} href={pdf.download_url ?? pdf.url} target="_blank" className={NOTICE_LINK_CLASS_NAME}>
            PDF {pdf.label ?? ""}
          </Link>
        ))}
      </div>
      {notice.synced_at ? <span className="text-xs text-gray-400">Sync {new Date(notice.synced_at).toLocaleString("it-IT")}</span> : null}
    </div>
  );
}

function NoticeRateDetails({ noticeId, rateDetails }: { noticeId: string; rateDetails: NoticeRateDetail[] }) {
  return (
    <div className="rounded-2xl border border-[#e5ece6] bg-white p-3">
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-gray-400">Rate e scadenze</p>
      <div className="mt-2 grid gap-2 md:grid-cols-3">
        {rateDetails.map((rate, index) => (
          <div key={`${noticeId}-${rate.label}-${rate.dueDate ?? "na"}-${index}`} className="rounded-xl border border-[#edf1eb] bg-[#f8faf7] px-3 py-2">
            <p className="text-xs font-semibold text-gray-700">{rate.label}</p>
            <p className="mt-1 text-xs text-gray-500">{rate.dueDate ?? "Scadenza non disponibile"}</p>
            <p className="mt-1 text-sm font-medium text-gray-900">{rate.amount ?? "Importo non disponibile"}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function NoticeResidualNotes({ noticeId, residualNotes }: { noticeId: string; residualNotes: string[] }) {
  return (
    <div className="rounded-2xl border border-[#e5ece6] bg-white p-3">
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-gray-400">Note aggiuntive</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {residualNotes.map((note, index) => (
          <span key={`${noticeId}-${note}-${index}`} className="rounded-full border border-[#dce6df] bg-[#f8faf7] px-3 py-1.5 text-xs text-gray-700">
            {note}
          </span>
        ))}
      </div>
    </div>
  );
}

type NoticeDetailsPanelProps = {
  detailInfoText: string;
  noticeId: string;
  spacing: string;
};

function NoticeDetailsPanel({ detailInfoText, noticeId, spacing }: NoticeDetailsPanelProps) {
  const detailFields = extractNoticeDetailFields(detailInfoText);
  const rateDetails = extractNoticeRateDetails(detailInfoText);
  const residualNotes = buildNoticeResidualNotes(detailInfoText, detailFields);
  return (
    <details className={`${spacing} rounded-2xl border border-gray-100 bg-gray-50/80 p-3`}>
      <summary className="cursor-pointer text-xs font-semibold uppercase tracking-[0.16em] text-gray-500">
        Dettagli informativi
      </summary>
      <div className="mt-3 space-y-3">
        {detailFields.length ? (
          <div className="grid gap-2 md:grid-cols-2">
            {detailFields.map((field, index) => (
              <div key={`${noticeId}-${field.label}-${index}`} className="rounded-2xl border border-[#e5ece6] bg-white px-3 py-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-gray-400">{field.label}</p>
                <p className="mt-1 text-sm leading-5 text-gray-800">{field.value}</p>
              </div>
            ))}
          </div>
        ) : null}
        {rateDetails.length ? <NoticeRateDetails noticeId={noticeId} rateDetails={rateDetails} /> : null}
        {residualNotes.length ? <NoticeResidualNotes noticeId={noticeId} residualNotes={residualNotes} /> : null}
      </div>
    </details>
  );
}

export function UtenzePaymentNoticeCard({ compact, notice }: { compact: boolean; notice: AnagraficaPaymentNotice }) {
  const layout = compact ? NOTICE_CARD_LAYOUTS.compact : NOTICE_CARD_LAYOUTS.full;
  const rateizationInsight = buildRateizationInsight(notice);
  return (
    <article className={`rounded-[24px] border border-[#e6ebe5] bg-[linear-gradient(180deg,_#ffffff,_#fbfcfa)] ${layout.padding}`}>
      <NoticeCardHeader notice={notice} />
      <div className={`${layout.spacing} grid gap-2 text-xs text-gray-600 md:grid-cols-3`}>
        <div>Carico: <span className="font-medium text-gray-900">{formatMoney(notice.importo_carico)}</span></div>
        <div>Riscosso: <span className="font-medium text-gray-900">{formatMoney(notice.importo_riscosso)}</span></div>
        <div>Rateizzato: <span className="font-medium text-gray-900">{formatMoney(notice.importo_rateizzato)}</span></div>
      </div>
      {rateizationInsight ? <NoticeRateizationPanel insight={rateizationInsight} spacing={layout.spacing} /> : null}
      <NoticeLinksRow notice={notice} spacing={layout.spacing} />
      {notice.detail_info_text ? <NoticeDetailsPanel detailInfoText={notice.detail_info_text} noticeId={notice.id} spacing={layout.spacing} /> : null}
    </article>
  );
}
