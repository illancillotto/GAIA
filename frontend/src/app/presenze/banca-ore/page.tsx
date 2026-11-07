"use client";

import Link from "next/link";

import { ProtectedPage } from "@/components/app/protected-page";
import { EmptyState } from "@/components/ui/empty-state";
import { CheckIcon } from "@/components/ui/icons";
import { getPresenzeCompanyLabel } from "@/lib/presenze-display";

import { formatMinutes, formatStandardDays } from "./banca-ore-format";
import {
  BankHoursAdjustmentPanel,
  BankHoursCcnlPanel,
  BankHoursCollaboratorsPanel,
  BankHoursControlPanel,
  BankHoursTimelinePanel,
} from "./banca-ore-sections";
import {
  createPresenzeBankHoursAdjustmentActions,
  createPresenzeBankHoursFormActions,
  usePresenzeBankHoursAutoload,
  usePresenzeBankHoursLoaders,
  usePresenzeBankHoursState,
} from "./use-presenze-banca-ore";

export default function PresenzeBankHoursPage() {
  const s = usePresenzeBankHoursState();
  const loaders = usePresenzeBankHoursLoaders(s);
  usePresenzeBankHoursAutoload(s, loaders);
  const formActions = createPresenzeBankHoursFormActions(s, loaders);
  const adjustmentActions = createPresenzeBankHoursAdjustmentActions(s, loaders);

  return (
    <ProtectedPage
      title="Banca Ore"
      description="Cruscotto HR per saldo importato, liquidazioni e rettifiche manuali della banca ore."
      breadcrumb="Giornaliere"
      requiredModule="presenze"
      requiredRoles={["hr_manager", "admin", "super_admin"]}
    >
      <div className="space-y-6">
        {s.error ? <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{s.error}</div> : null}
        {s.success ? <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{s.success}</div> : null}

        <BankHoursControlPanel {...s} />

        <div className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
          <BankHoursCollaboratorsPanel {...s} />

          <div className="space-y-6">
            <article className="panel-card">
              <div className="mb-4 flex items-start justify-between gap-4">
                <div>
                  <p className="section-title">{s.detail?.collaborator.name ?? "Seleziona un collaboratore"}</p>
                  <p className="section-copy">
                    {s.detail
                      ? `${s.detail.collaborator.employee_code} · ${getPresenzeCompanyLabel(s.detail.collaborator.company_label, s.detail.collaborator.company_code, "Globale")}`
                      : "Apri una riga per vedere snapshot giornaliere, saldo disponibile e workflow manuale."}
                  </p>
                </div>
                {s.detail ? (
                  <Link href={`/presenze/collaboratori/${s.detail.collaborator.id}`} className="btn-secondary">
                    Apri scheda
                  </Link>
                ) : null}
              </div>

              {s.detailLoading ? (
                <p className="text-sm text-gray-500">Caricamento dettaglio banca ore...</p>
              ) : !s.detail ? (
                <EmptyState icon={CheckIcon} title="Nessun collaboratore selezionato" description="Seleziona una riga dalla tabella per aprire il monitoraggio puntuale della banca ore." />
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-2xl border border-teal-100 bg-teal-50 p-4">
                    <p className="text-xs uppercase tracking-[0.16em] text-teal-700">Saldo importato giornaliere</p>
                    <p className="mt-2 text-2xl font-semibold text-teal-950">{formatMinutes(s.detail.imported_balance_minutes)}</p>
                  </div>
                  <div className="rounded-2xl border border-sky-100 bg-sky-50 p-4">
                    <p className="text-xs uppercase tracking-[0.16em] text-sky-700">Rettifiche approvate</p>
                    <p className="mt-2 text-2xl font-semibold text-sky-950">{formatMinutes(s.detail.approved_adjustment_minutes)}</p>
                  </div>
                  <div className="rounded-2xl border border-emerald-100 bg-emerald-50 p-4">
                    <p className="text-xs uppercase tracking-[0.16em] text-emerald-700">Saldo effettivo</p>
                    <p className={`mt-2 text-2xl font-semibold ${s.detail.effective_balance_minutes < 0 ? "text-rose-700" : "text-emerald-950"}`}>{formatMinutes(s.detail.effective_balance_minutes)}</p>
                  </div>
                  <div className="rounded-2xl border border-amber-100 bg-amber-50 p-4">
                    <p className="text-xs uppercase tracking-[0.16em] text-amber-700">Disponibile a scarico</p>
                    <p className="mt-2 text-2xl font-semibold text-amber-950">{formatMinutes(s.detail.available_debit_minutes)}</p>
                    <p className="mt-2 text-xs text-amber-800">Equivalente standard: {formatStandardDays(s.detail.available_debit_days)}</p>
                  </div>
                </div>
              )}
            </article>

            <BankHoursAdjustmentPanel {...s} {...formActions} />

            <BankHoursCcnlPanel {...s} />

            <BankHoursTimelinePanel {...s} {...adjustmentActions} />
          </div>
        </div>
      </div>
    </ProtectedPage>
  );
}
