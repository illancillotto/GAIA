import { formatDateTime } from "@/lib/presentation";
import type { BonificaUserStaging } from "@/types/api";

export function StagingDetailPanels({ item }: { item: BonificaUserStaging }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="rounded-2xl border border-gray-100 bg-white p-5">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gray-400">Anagrafica</p>
        <div className="mt-3 grid gap-2 text-sm text-gray-700">
          <Row label="Nome" value={[item.last_name, item.first_name].filter(Boolean).join(" ") || item.business_name || "—"} />
          <Row label="CF/PIVA" value={orDash(item.tax)} />
          <Row label="Email" value={orDash(item.email)} />
          <Row label="Telefono" value={orDash(item.phone)} />
          <Row label="Mobile" value={orDash(item.mobile)} />
          <Row label="Ruolo" value={orDash(item.role)} />
          <Row label="Enabled" value={item.enabled ? "Si" : "No"} />
        </div>
      </div>
      <div className="rounded-2xl border border-gray-100 bg-white p-5">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gray-400">Stato</p>
        <div className="mt-3 grid gap-2 text-sm text-gray-700">
          <Row label="review_status" value={item.review_status} />
          <Row label="wc_id" value={String(item.wc_id)} />
          <Row label="Synced at" value={formatDateTime(item.wc_synced_at)} />
          <Row label="Reviewed at" value={formatDateTime(item.reviewed_at)} />
          <Row label="Matched subject" value={orDash(item.matched_subject_display_name)} />
        </div>
      </div>
      <div className="rounded-2xl border border-gray-100 bg-white p-5 lg:col-span-2">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gray-400">Mismatch fields</p>
        <pre className="mt-3 overflow-x-auto rounded-xl border border-gray-100 bg-gray-50 p-4 text-xs text-gray-700">
          {item.mismatch_fields ? JSON.stringify(item.mismatch_fields, null, 2) : "—"}
        </pre>
      </div>
    </div>
  );
}

function orDash(value: string | null): string {
  return value ?? "—";
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-3">
      <span className="text-gray-500">{label}</span>
      <span className="font-medium text-gray-900">{value}</span>
    </div>
  );
}
