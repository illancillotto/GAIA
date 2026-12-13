import type { ReactNode } from "react";

import { adjustmentStatusLabel, formatDateLabel, formatDateTimeLabel } from "@/components/presenze/recuperi/recuperi-format";
import { EmptyState } from "@/components/ui/empty-state";
import { DocumentIcon } from "@/components/ui/icons";
import { formatStandardDailyMinutes } from "@/lib/presenze-collaboratore-detail-helpers";
import { getPresenzeCompanyLabel } from "@/lib/presenze-display";
import type { PresenzeBankHoursAdjustment } from "@/types/api";

import { AdjustmentFormFields } from "./adjustment-form-fields";
import {
  adjustmentKindLabel,
  adjustmentStatusTone,
  contractProfileSourceLabel,
  formatContractKind,
  formatMinutes,
  formatStandardDays,
  CCNL_TOTAL_TILES,
  DASHBOARD_TOTAL_TILES,
} from "./banca-ore-format";
import {
  EMPTY_FORM,
  type PresenzeBankHoursAdjustmentActions,
  type PresenzeBankHoursFormActions,
  type PresenzeBankHoursState,
} from "./use-presenze-banca-ore";

export function BankHoursProfileField({
  label,
  valueClassName,
  children,
}: {
  label: string;
  valueClassName: string;
  children: ReactNode;
}) {
  return (
    <div>
      <p className="text-xs uppercase tracking-[0.14em] text-gray-400">{label}</p>
      <p className={valueClassName}>{children}</p>
    </div>
  );
}

function GuidanceTile({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rounded-xl bg-white/70 px-3 py-2">
      <p className="text-[11px] uppercase tracking-[0.14em]">{label}</p>
      <p className="mt-1 font-semibold">{children}</p>
    </div>
  );
}

function TimelineSection({
  title,
  isEmpty,
  emptyText,
  children,
}: {
  title: string;
  isEmpty: boolean;
  emptyText: string;
  children: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-gray-100 bg-gray-50 p-4">
      <p className="mb-3 text-xs uppercase tracking-[0.16em] text-gray-400">{title}</p>
      {isEmpty ? (
        <p className="text-sm text-gray-500">{emptyText}</p>
      ) : (
        <div className="space-y-3">
          {children}
        </div>
      )}
    </div>
  );
}

type BankHoursControlPanelProps = Pick<
  PresenzeBankHoursState,
  | "dashboard"
  | "dateFrom"
  | "setDateFrom"
  | "dateTo"
  | "setDateTo"
  | "searchTerm"
  | "setSearchTerm"
  | "negativeOnly"
  | "setNegativeOnly"
  | "pendingAdjustmentsOnly"
  | "setPendingAdjustmentsOnly"
  | "manualAdjustmentsOnly"
  | "setManualAdjustmentsOnly"
>;

export function BankHoursControlPanel({
  dashboard,
  dateFrom,
  setDateFrom,
  dateTo,
  setDateTo,
  searchTerm,
  setSearchTerm,
  negativeOnly,
  setNegativeOnly,
  pendingAdjustmentsOnly,
  setPendingAdjustmentsOnly,
  manualAdjustmentsOnly,
  setManualAdjustmentsOnly,
}: BankHoursControlPanelProps) {
  const filterToggles = [
    { label: "Solo saldi negativi", active: negativeOnly, setActive: setNegativeOnly, activeClassName: "bg-rose-600 text-white", idleClassName: "bg-rose-50 text-rose-700" },
    { label: "Solo rettifiche in attesa", active: pendingAdjustmentsOnly, setActive: setPendingAdjustmentsOnly, activeClassName: "bg-amber-600 text-white", idleClassName: "bg-amber-50 text-amber-700" },
    { label: "Solo con rettifiche manuali", active: manualAdjustmentsOnly, setActive: setManualAdjustmentsOnly, activeClassName: "bg-sky-700 text-white", idleClassName: "bg-sky-50 text-sky-700" },
  ];

  return (
    <article className="panel-card space-y-5 overflow-hidden bg-[radial-gradient(circle_at_top_left,_rgba(13,148,136,0.12),_transparent_38%),radial-gradient(circle_at_top_right,_rgba(251,191,36,0.14),_transparent_34%),#ffffff]">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="section-title">Controllo banca ore</p>
          <p className="section-copy">Saldo importato dai riepiloghi giornaliere, piu workflow GAIA per carichi, scarichi, liquidazioni e correzioni HR.</p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="block text-sm font-medium text-gray-700">
            Dal
            <input className="form-control mt-1" type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} />
          </label>
          <label className="block text-sm font-medium text-gray-700">
            Al
            <input className="form-control mt-1" type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} />
          </label>
          <label className="block text-sm font-medium text-gray-700">
            Cerca
            <input className="form-control mt-1 w-56" value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)} placeholder="Nome, matricola, azienda" />
          </label>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        {DASHBOARD_TOTAL_TILES.map((tile) => (
          <div key={tile.key} className={tile.cardClassName}>
            <p className={tile.labelClassName}>{tile.label}</p>
            <p className={tile.valueClassName}>{formatMinutes(dashboard?.[tile.key])}</p>
          </div>
        ))}
        <div className="rounded-2xl border border-rose-100 bg-rose-50/80 p-4">
          <p className="text-xs uppercase tracking-[0.16em] text-rose-700">Workflow critico</p>
          <p className="mt-2 text-2xl font-semibold text-rose-950">{dashboard?.pending_adjustments_total ?? 0} in attesa · {dashboard?.negative_balance_total ?? 0} negativi</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {filterToggles.map((toggle) => (
          <button key={toggle.label} className={`rounded-full px-3 py-1.5 text-sm font-medium transition ${toggle.active ? toggle.activeClassName : toggle.idleClassName}`} type="button" onClick={() => toggle.setActive((current) => !current)}>
            {toggle.label}
          </button>
        ))}
      </div>
    </article>
  );
}

type BankHoursCollaboratorsPanelProps = Pick<PresenzeBankHoursState, "loading" | "dashboard" | "selectedCollaboratorId" | "setSelectedCollaboratorId">;

export function BankHoursCollaboratorsPanel({
  loading,
  dashboard,
  selectedCollaboratorId,
  setSelectedCollaboratorId,
}: BankHoursCollaboratorsPanelProps) {
  return (
    <article className="panel-card">
      <div className="mb-4">
        <p className="section-title">Saldo per collaboratore</p>
        <p className="section-copy">Apri una riga per vedere l&apos;ultimo snapshot giornaliere, il saldo effettivo e il workflow manuale GAIA.</p>
      </div>
      {loading ? (
        <p className="text-sm text-gray-500">Caricamento dashboard banca ore...</p>
      ) : !dashboard || dashboard.items.length === 0 ? (
        <EmptyState icon={DocumentIcon} title="Nessun saldo banca ore" description="Nel periodo selezionato non risultano snapshot banca ore o rettifiche manuali." />
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200 text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-[0.14em] text-gray-500">
                <th className="py-3 pr-4">Collaboratore</th>
                <th className="py-3 pr-4">Importato</th>
                <th className="py-3 pr-4">Rettifiche</th>
                <th className="py-3 pr-4">Effettivo</th>
                <th className="py-3 pr-4">Liquidato</th>
                <th className="py-3">Workflow</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {dashboard.items.map((item) => {
                const isSelected = item.collaborator_id === selectedCollaboratorId;
                return (
                  <tr
                    key={item.collaborator_id}
                    onClick={() => setSelectedCollaboratorId(item.collaborator_id)}
                    className={`cursor-pointer transition ${isSelected ? "bg-[#eef9f7]" : "hover:bg-gray-50"}`}
                  >
                    <td className="py-3 pr-4">
                      <p className="font-medium text-gray-900">{item.collaborator_name}</p>
                      <p className="text-xs text-gray-500">{item.employee_code} · {getPresenzeCompanyLabel(null, item.company_code, "Globale")}</p>
                      <div className="mt-2 flex flex-wrap gap-2 text-[11px]">
                        <span className="rounded-full bg-gray-100 px-2.5 py-1 text-gray-700">{formatContractKind(item.contract_kind)}</span>
                        <span className="rounded-full bg-cyan-50 px-2.5 py-1 text-cyan-700">Std {formatStandardDailyMinutes(item.standard_daily_minutes)}</span>
                        <span className={`rounded-full px-2.5 py-1 ${item.contract_profile_source === "missing" ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-700"}`}>
                          {contractProfileSourceLabel(item.contract_profile_source)}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 pr-4 text-teal-800">{formatMinutes(item.imported_balance_minutes)}</td>
                    <td className="py-3 pr-4 text-sky-800">{formatMinutes(item.approved_adjustment_minutes)}</td>
                    <td className={`py-3 pr-4 font-semibold ${item.effective_balance_minutes < 0 ? "text-rose-700" : "text-emerald-700"}`}>{formatMinutes(item.effective_balance_minutes)}</td>
                    <td className="py-3 pr-4 text-amber-800">{formatMinutes(item.liquidation_minutes_total)}</td>
                    <td className="py-3">
                      {item.pending_adjustment_count > 0 ? (
                        <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-800">{item.pending_adjustment_count} in attesa</span>
                      ) : item.last_adjustment_status ? (
                        <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${adjustmentStatusTone(item.last_adjustment_status)}`}>{adjustmentStatusLabel(item.last_adjustment_status)}</span>
                      ) : (
                        <span className="text-xs text-gray-400">Nessuna rettifica</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </article>
  );
}

type BankHoursAdjustmentPanelProps = Pick<PresenzeBankHoursState, "detail" | "form" | "setForm" | "saving" | "selectedCollaboratorId">
  & PresenzeBankHoursFormActions;

export function BankHoursAdjustmentPanel({
  detail,
  form,
  setForm,
  saving,
  selectedCollaboratorId,
  handleSubmit,
  applyLiquidationGuidance,
}: BankHoursAdjustmentPanelProps) {
  return (
    <article className="panel-card">
      <div className="mb-4">
        <p className="section-title">Rettifica / liquidazione</p>
        <p className="section-copy">Gli scarichi e le liquidazioni non possono andare oltre il saldo disponibile alla data del movimento. Le modifiche entrano in saldo solo dopo approvazione HR.</p>
      </div>
      {detail ? (
        <div className="mb-4 grid gap-3 rounded-2xl border border-gray-100 bg-gray-50 p-4 md:grid-cols-3">
          <BankHoursProfileField label="Profilo contrattuale" valueClassName="mt-1 text-sm font-semibold text-gray-900">{formatContractKind(detail.collaborator.contract_kind)}</BankHoursProfileField>
          <BankHoursProfileField label="Orario standard" valueClassName="mt-1 text-sm font-semibold text-gray-900">{formatStandardDailyMinutes(detail.collaborator.standard_daily_minutes)}</BankHoursProfileField>
          <BankHoursProfileField label="Qualita profilo" valueClassName={`mt-1 text-sm font-semibold ${detail.contract_profile_source === "missing" ? "text-rose-700" : "text-emerald-700"}`}>
            {contractProfileSourceLabel(detail.contract_profile_source)}
          </BankHoursProfileField>
        </div>
      ) : null}
      <AdjustmentFormFields form={form} setForm={setForm} />
      <div className="mt-3 rounded-2xl border border-gray-100 bg-gray-50 px-4 py-3 text-sm text-gray-600">
        Tipo attivo: <span className="font-medium text-gray-900">{adjustmentKindLabel(form.kind)}</span>
        {detail ? (
          <>
            <span className="ml-3">Disponibile: <span className="font-medium text-gray-900">{formatMinutes(detail.available_debit_minutes)}</span></span>
            <span className="ml-3">Giorni equivalenti: <span className="font-medium text-gray-900">{formatStandardDays(detail.available_debit_days)}</span></span>
          </>
        ) : null}
      </div>
      {detail ? (
        <div className={`mt-3 rounded-2xl border px-4 py-3 text-sm ${detail.liquidation_guidance.requires_profile_review ? "border-amber-200 bg-amber-50 text-amber-800" : "border-sky-100 bg-sky-50 text-sky-800"}`}>
          <p className="font-medium">Liquidazione guidata</p>
          <p className="mt-1">
            Candidato da straordinario: <span className="font-semibold">{formatMinutes(detail.liquidation_guidance.candidate_minutes_from_overtime)}</span>
            {" · "}
            Proposta: <span className="font-semibold">{formatMinutes(detail.liquidation_guidance.suggested_minutes)}</span>
            {" · "}
            Giorni standard: <span className="font-semibold">{formatStandardDays(detail.liquidation_guidance.suggested_days)}</span>
          </p>
          <p className="mt-2 text-xs">
            Bucket inclusi: <span className="font-semibold">{detail.liquidation_guidance.included_overtime_buckets.join(", ") || "nessuno"}</span>
            {" · "}
            Profilo derivato liquidabile: <span className="font-semibold">{detail.liquidation_guidance.allow_derived_profile ? "si" : "no"}</span>
            {" · "}
            Soglia minima: <span className="font-semibold">{formatMinutes(detail.liquidation_guidance.min_suggested_minutes)}</span>
          </p>
          <div className="mt-3 grid gap-3 md:grid-cols-3">
            <GuidanceTile label="Liquidabile">{formatMinutes(detail.liquidation_guidance.liquidable_minutes)}</GuidanceTile>
            <GuidanceTile label="Resta in banca ore">{formatMinutes(detail.liquidation_guidance.keep_in_bank_minutes)}</GuidanceTile>
            <GuidanceTile label="Da revisione HR">{formatMinutes(detail.liquidation_guidance.review_minutes)}</GuidanceTile>
          </div>
          {detail.liquidation_guidance.notes.map((note) => (
            <p key={note} className="mt-1">{note}</p>
          ))}
        </div>
      ) : null}
      <div className="mt-4 flex flex-wrap gap-3">
        <button className="btn-primary" type="button" disabled={saving || !selectedCollaboratorId} onClick={() => void handleSubmit()}>
          {saving ? "Salvataggio..." : form.id ? "Aggiorna movimento" : "Crea movimento"}
        </button>
        {detail ? (
          <button className="btn-secondary" type="button" disabled={saving || detail.liquidation_guidance.suggested_minutes <= 0} onClick={applyLiquidationGuidance}>
            Proponi liquidazione
          </button>
        ) : null}
        {form.id ? (
          <button className="btn-secondary" type="button" onClick={() => setForm(EMPTY_FORM)}>
            Annulla modifica
          </button>
        ) : null}
      </div>
    </article>
  );
}

type BankHoursCcnlPanelProps = Pick<PresenzeBankHoursState, "detail">;

export function BankHoursCcnlPanel({
  detail,
}: BankHoursCcnlPanelProps) {
  return (
    <article className="panel-card">
      <div className="mb-4">
        <p className="section-title">Quadro CCNL periodo</p>
        <p className="section-copy">Contesto contrattuale del periodo selezionato: notturno, festivo, straordinario e soglia mensile Art. 82.</p>
      </div>
      {!detail ? (
        <p className="text-sm text-gray-500">Seleziona un collaboratore per vedere il riepilogo CCNL del periodo.</p>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {CCNL_TOTAL_TILES.map((tile) => (
              <div key={tile.key} className={tile.cardClassName}>
                <p className={tile.labelClassName}>{tile.label}</p>
                <p className={tile.valueClassName}>{formatMinutes(detail.compensation_summary[tile.key])}</p>
              </div>
            ))}
          </div>
          <div className="grid gap-3 rounded-2xl border border-gray-100 bg-gray-50 p-4 md:grid-cols-3">
            <BankHoursProfileField label="Notti nel periodo" valueClassName="mt-1 text-sm font-semibold text-gray-900">{detail.compensation_summary.night_shift_days_total}</BankHoursProfileField>
            <BankHoursProfileField label="Picco mensile notti" valueClassName="mt-1 text-sm font-semibold text-gray-900">{detail.compensation_summary.max_monthly_night_shift_count}</BankHoursProfileField>
            <BankHoursProfileField label="Bonus Art. 82" valueClassName={`mt-1 text-sm font-semibold ${detail.compensation_summary.ordinary_night_bonus_threshold_met ? "text-emerald-700" : "text-amber-700"}`}>
              {detail.compensation_summary.ordinary_night_bonus_rate ? `${detail.compensation_summary.ordinary_night_bonus_rate}%` : "non applicabile"}
            </BankHoursProfileField>
          </div>
        </div>
      )}
    </article>
  );
}

type BankHoursAdjustmentRowProps = Pick<PresenzeBankHoursState, "saving" | "deletingId" | "setForm">
  & PresenzeBankHoursAdjustmentActions
  & { item: PresenzeBankHoursAdjustment };

export function BankHoursAdjustmentRow({
  item,
  saving,
  deletingId,
  setForm,
  handleReview,
  handleDelete,
}: BankHoursAdjustmentRowProps) {
  return (
    <div className="rounded-2xl border border-white bg-white px-4 py-3">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <p className="font-medium text-gray-900">{item.adjustment_date} · {adjustmentKindLabel(item.kind)}</p>
          <p className={`mt-1 text-sm font-semibold ${item.delta_minutes < 0 ? "text-rose-700" : "text-emerald-700"}`}>{formatMinutes(item.delta_minutes)}</p>
          <p className="mt-1 text-sm text-gray-600">{item.reason}</p>
          {item.note ? <p className="mt-1 text-sm text-gray-500">{item.note}</p> : null}
          <p className="mt-2 text-xs text-gray-400">Creata da {item.created_by_label ?? "sistema"} · {formatDateTimeLabel(item.created_at)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${adjustmentStatusTone(item.approval_status)}`}>{adjustmentStatusLabel(item.approval_status)}</span>
          <button
            className="btn-secondary text-xs"
            type="button"
            onClick={() =>
              setForm({
                id: item.id,
                adjustmentDate: item.adjustment_date,
                kind: item.kind,
                deltaHours: String(item.delta_minutes / 60),
                reason: item.reason,
                note: item.note ?? "",
              })
            }
          >
            Modifica
          </button>
          {item.approval_status === "pending" ? (
            <>
              <button className="btn-secondary text-xs" type="button" disabled={saving} onClick={() => void handleReview(item.id, "approved")}>
                Approva
              </button>
              <button className="btn-secondary text-xs" type="button" disabled={saving} onClick={() => void handleReview(item.id, "rejected")}>
                Respinge
              </button>
            </>
          ) : null}
          <button className="btn-secondary text-xs" type="button" disabled={deletingId === item.id} onClick={() => void handleDelete(item.id)}>
            {deletingId === item.id ? "Eliminazione..." : "Elimina"}
          </button>
        </div>
      </div>
    </div>
  );
}

type BankHoursTimelinePanelProps = Pick<PresenzeBankHoursState, "detail" | "detailLoading" | "saving" | "deletingId" | "setForm">
  & PresenzeBankHoursAdjustmentActions;

export function BankHoursTimelinePanel({
  detail,
  detailLoading,
  saving,
  deletingId,
  setForm,
  handleReview,
  handleDelete,
}: BankHoursTimelinePanelProps) {
  return (
    <article className="panel-card">
      <div className="mb-4">
        <p className="section-title">Timeline banca ore</p>
        <p className="section-copy">Snapshot mensili importati dalle giornaliere e workflow rettifiche nello stesso intervallo.</p>
      </div>
      {detailLoading ? (
        <p className="text-sm text-gray-500">Caricamento timeline...</p>
      ) : !detail ? (
        <p className="text-sm text-gray-500">Seleziona un collaboratore per vedere snapshot e rettifiche.</p>
      ) : (
        <div className="space-y-4">
          <TimelineSection title="Snapshot giornaliere" isEmpty={detail.snapshots.length === 0} emptyText="Nessuno snapshot banca ore nel periodo selezionato.">
            {detail.snapshots.map((item) => (
              <div key={`${item.period_start}-${item.period_end}`} className="rounded-2xl border border-white bg-white px-4 py-3">
                <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
                  <div>
                    <p className="font-medium text-gray-900">{formatDateLabel(item.period_start)} → {formatDateLabel(item.period_end)}</p>
                    <p className="text-xs text-gray-500">{item.description}</p>
                  </div>
                  <div className="flex flex-wrap gap-2 text-xs text-gray-700">
                    <span className="rounded-full bg-teal-50 px-2.5 py-1">Prec. {formatMinutes(item.residuo_prec_minutes)}</span>
                    <span className="rounded-full bg-emerald-50 px-2.5 py-1">Maturato {formatMinutes(item.spettante_minutes)}</span>
                    <span className="rounded-full bg-amber-50 px-2.5 py-1">Fruito {formatMinutes(item.fruito_minutes)}</span>
                    <span className="rounded-full bg-sky-50 px-2.5 py-1">Saldo {formatMinutes(item.saldo_totale_minutes)}</span>
                  </div>
                </div>
              </div>
            ))}
          </TimelineSection>

          <TimelineSection title="Workflow manuale" isEmpty={detail.adjustments.length === 0} emptyText="Nessuna rettifica o liquidazione nel periodo selezionato.">
            {detail.adjustments.map((item) => (
              <BankHoursAdjustmentRow key={item.id} item={item} saving={saving} deletingId={deletingId} setForm={setForm} handleReview={handleReview} handleDelete={handleDelete} />
            ))}
          </TimelineSection>
        </div>
      )}
    </article>
  );
}
