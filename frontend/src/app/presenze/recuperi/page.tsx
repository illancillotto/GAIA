"use client";

import Link from "next/link";

import { ProtectedPage } from "@/components/app/protected-page";
import { adjustmentStatusLabel, formatDateLabel, recoveryBalanceTone } from "@/components/presenze/recuperi/recuperi-format";
import {
  RecoveryDetailTile,
  RecuperiAdjustmentForm,
  RecuperiCollaboratorsPanel,
  RecuperiControlPanel,
  RecuperiMovementsPanel,
} from "@/components/presenze/recuperi/recuperi-sections";
import {
  createPresenzeRecuperiAdjustmentActions,
  createPresenzeRecuperiFormActions,
  usePresenzeRecuperiAutoload,
  usePresenzeRecuperiLoaders,
  usePresenzeRecuperiState,
} from "@/components/presenze/recuperi/use-presenze-recuperi";
import { EmptyState } from "@/components/ui/empty-state";
import { CheckIcon } from "@/components/ui/icons";

export default function PresenzeRecuperiPage() {
  const s = usePresenzeRecuperiState();
  const loaders = usePresenzeRecuperiLoaders(s);
  usePresenzeRecuperiAutoload(s, loaders);
  const formActions = createPresenzeRecuperiFormActions(s, loaders);
  const adjustmentActions = createPresenzeRecuperiAdjustmentActions(s, loaders, formActions);

  return (
    <ProtectedPage
      title="Recuperi giornaliere"
      description="Dashboard HR per controllo, monitoraggio e rettifica dei recuperi maturati e fruiti."
      breadcrumb="Giornaliere"
      requiredModule="presenze"
      requiredRoles={["hr_manager", "admin", "super_admin"]}
    >
      <div className="space-y-6">
        {s.error ? <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{s.error}</div> : null}
        {s.success ? <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{s.success}</div> : null}

        <RecuperiControlPanel {...s} />

        <div className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
          <RecuperiCollaboratorsPanel {...s} />

          <div className="space-y-6">
            <article className="panel-card">
              <div className="mb-4 flex items-start justify-between gap-4">
                <div>
                  <p className="section-title">{s.selectedItem?.collaborator_name ?? "Seleziona un collaboratore"}</p>
                  <p className="section-copy">
                    {s.selectedItem ? `${s.selectedItem.employee_code} · azienda ${s.selectedItem.company_code ?? "n/d"}` : "Apri una riga per vedere dettaglio saldi e cronologia."}
                  </p>
                </div>
                {s.selectedItem ? (
                  <Link href={`/presenze/collaboratori/${s.selectedItem.collaborator_id}`} className="btn-secondary">
                    Apri scheda
                  </Link>
                ) : null}
              </div>

              {s.selectedItem ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <RecoveryDetailTile label="Saldo" valueClassName={`mt-2 text-2xl font-semibold ${recoveryBalanceTone(s.selectedItem.balance_days)}`}>{s.selectedItem.balance_days}</RecoveryDetailTile>
                  <RecoveryDetailTile label="Validazioni pendenti" valueClassName="mt-2 text-2xl font-semibold text-amber-900">{s.selectedItem.pending_validation_count}</RecoveryDetailTile>
                  <RecoveryDetailTile label="Rettifiche in attesa" valueClassName="mt-2 text-2xl font-semibold text-orange-900">{s.selectedItem.pending_adjustment_count}</RecoveryDetailTile>
                  <RecoveryDetailTile label="Ultimo workflow HR" valueClassName="mt-2 text-base font-semibold text-gray-900">{s.selectedItem.last_adjustment_status ? adjustmentStatusLabel(s.selectedItem.last_adjustment_status) : "—"}</RecoveryDetailTile>
                  <RecoveryDetailTile label="Ultimo maturato" valueClassName="mt-2 text-base font-semibold text-gray-900">{formatDateLabel(s.selectedItem.last_matured_date)}</RecoveryDetailTile>
                  <RecoveryDetailTile label="Ultimo fruito" valueClassName="mt-2 text-base font-semibold text-gray-900">{formatDateLabel(s.selectedItem.last_used_date)}</RecoveryDetailTile>
                </div>
              ) : (
                <EmptyState icon={CheckIcon} title="Nessun collaboratore selezionato" description="Seleziona una riga dalla tabella per aprire il monitoraggio puntuale del saldo recuperi." />
              )}
            </article>

            <RecuperiAdjustmentForm {...s} {...formActions} />

            <RecuperiMovementsPanel {...s} {...adjustmentActions} />
          </div>
        </div>
      </div>
    </ProtectedPage>
  );
}
