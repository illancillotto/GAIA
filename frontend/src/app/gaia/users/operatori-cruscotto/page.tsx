"use client";

import Link from "next/link";

import { ProtectedPage } from "@/components/app/protected-page";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { MetricCard } from "@/components/ui/metric-card";
import { AlertTriangleIcon, UserIcon } from "@/components/ui/icons";
import { OperatorAssets } from "@/features/dotazioni/OperatorAssets";

import { formatDate, formatDateTime, formatMinutes, NETWORK_TRACKING_WIKI_HREF } from "./operatori-cruscotto-format";
import {
  ErrorNotice,
  GaiaSummarySection,
  NetworkSection,
  NoticeBox,
  OperatorListPanel,
  SectionHeading,
  SelectedOperatorCard,
  StatTile,
  VehiclesSection,
} from "./operatori-cruscotto-sections";
import {
  useOperatorCruscottoBaseLoad,
  useOperatorCruscottoState,
  useOperatorFilteredRows,
  useOperatorHealthRows,
  useOperatorQuickMetrics,
  useSelectedOperatorBundle,
  useSelectedOperatorMetrics,
  useSelectedOperatorNetworkPeers,
  useSelectedOperatorTimeline,
} from "./use-operatori-cruscotto";

function OperatorCruscottoContent() {
  const s = useOperatorCruscottoState();
  useOperatorCruscottoBaseLoad(s);
  const rows = useOperatorHealthRows(s);
  const filtered = useOperatorFilteredRows(s, rows);
  useSelectedOperatorBundle(s, rows);
  const selected = useSelectedOperatorMetrics(s, rows);
  const timeline = useSelectedOperatorTimeline(s, selected);
  const peers = useSelectedOperatorNetworkPeers(s);
  const quickMetrics = useOperatorQuickMetrics(rows);

  return (
    <div className="space-y-6">
      <article className="panel-card border-[#d9e5dc] bg-[radial-gradient(circle_at_top_left,_rgba(140,179,157,0.16),_transparent_38%),linear-gradient(180deg,#ffffff_0%,#f8fbf8_100%)]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="section-title">Cruscotto operatori</p>
            <p className="section-copy">
              Vista unica per operatore con segnali GAIA, giornaliere, rete e utilizzo mezzi nello stesso contesto operativo.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link className="btn-secondary" href="/operazioni/operatori">Apri gestione operatori</Link>
            <Link className="btn-secondary" href="/presenze/anomalie">Apri anomalie giornaliere</Link>
            <Link className="btn-secondary" href={NETWORK_TRACKING_WIKI_HREF}>Apri assistente rete</Link>
          </div>
        </div>

        <div className="surface-grid mt-6">
          <MetricCard label="Operatori" value={s.operators.length} sub="Perimetro caricato" />
          <MetricCard label="Con anomalie" value={quickMetrics.anomalyOperators} sub="Operatori con almeno un segnale da verificare" variant="warning" />
          <MetricCard label="Mappati GAIA" value={quickMetrics.mappedGaiaOperators} sub="Operatori collegati a utente applicativo" />
          <MetricCard label="Mappati giornaliere" value={quickMetrics.mappedPresenzeOperators} sub={`Collaboratore disponibile a ${s.monthBounds.label}`} />
          <MetricCard label="Con device rete" value={quickMetrics.networkedOperators} sub="Operatori con almeno un dispositivo assegnato" />
        </div>
      </article>

      <ErrorNotice message={s.loadError} />

      <div className="grid gap-6 xl:grid-cols-[360px_minmax(0,1fr)]">
        <OperatorListPanel {...s} {...filtered} />

        <div className="space-y-6">
          {!selected.selectedRow ? (
            <article className="panel-card">
              <EmptyState icon={UserIcon} title="Seleziona un operatore" description="Apri un operatore a sinistra per vedere la scheda aggregata." />
            </article>
          ) : (
            <>
              <SelectedOperatorCard {...s} {...selected} selectedRow={selected.selectedRow} />

              <ErrorNotice message={s.detailError} />

              {s.detailLoading ? (
                <article className="panel-card text-sm text-gray-500">Caricamento scheda operatore.</article>
              ) : s.selectedBundle ? (
                <>
                  <OperatorAssets key={s.selectedBundle.detail.operator.id} userId={s.selectedBundle.detail.operator.gaia_user_id} />
                  <div className="grid gap-6 xl:grid-cols-2">
                    <GaiaSummarySection {...s} selectedBundle={s.selectedBundle} selectedRow={selected.selectedRow} />

                    <article className="panel-card">
                      <SectionHeading title="Riepilogo giornaliere" copy="Presenze e saldo eventi del mese operativo corrente." aside={<AlertTriangleIcon className="h-5 w-5 text-gray-400" />} />
                      {s.presenzeAccessEnabled ? s.selectedBundle.collaborator ? (
                        <>
                          <div className="mt-4 grid gap-3 sm:grid-cols-2">
                            <StatTile label="Collaboratore" value={s.selectedBundle.collaborator.name} meta={<>Matricola {s.selectedBundle.collaborator.employee_code}</>} />
                            <StatTile label="Ultima presenza" value={formatDateTime(s.selectedBundle.collaborator.last_seen_at)} meta={<>{selected.selectedPresenzeAnomalies.length} giornate anomale nel mese</>} />
                          </div>

                          <div className="mt-4 rounded-2xl border border-gray-100">
                            <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
                              <p className="text-sm font-medium text-gray-900">Saldi ed eventi</p>
                              <Link className="text-xs font-medium text-[#1D4E35] underline" href={`/presenze/collaboratori/${s.selectedBundle.collaborator.id}`}>
                                Apri dettaglio giornaliere
                              </Link>
                            </div>
                            <div className="divide-y divide-gray-100">
                              {s.selectedBundle.presenzeSummary.slice(0, 6).map((item) => (
                                <div key={item.id} className="grid gap-2 px-4 py-3 sm:grid-cols-[1fr_auto]">
                                  <div>
                                    <p className="text-sm font-medium text-gray-900">{item.description}</p>
                                    <p className="mt-1 text-xs text-gray-500">
                                      {item.valid_from ? `${formatDate(item.valid_from)} - ${formatDate(item.valid_to)}` : `${s.monthBounds.label}`}
                                    </p>
                                  </div>
                                  <div className="text-right text-xs text-gray-600">
                                    <p>Saldo {formatMinutes(item.saldo_minutes)}</p>
                                    <p>Fruito {formatMinutes(item.fruito_minutes)}</p>
                                  </div>
                                </div>
                              ))}
                              {s.selectedBundle.presenzeSummary.length === 0 ? (
                                <div className="px-4 py-6 text-sm text-gray-500">Nessun riepilogo giornaliere disponibile per il mese corrente.</div>
                              ) : null}
                            </div>
                          </div>
                        </>
                      ) : (
                        <NoticeBox>Nessun collaboratore giornaliere collegato a questo operatore.</NoticeBox>
                      ) : (
                        <NoticeBox>Il tuo profilo non ha accesso al modulo Giornaliere.</NoticeBox>
                      )}
                    </article>
                  </div>

                  <div className="grid gap-6 xl:grid-cols-2">
                    <NetworkSection {...s} {...selected} {...peers} selectedBundle={s.selectedBundle} />

                    <VehiclesSection selectedBundle={s.selectedBundle} />
                  </div>

                  <article className="panel-card">
                    <SectionHeading title="Timeline unificata" copy="Ultimi segnali rilevanti tra login, giornaliere, rete e mezzi." aside={<Badge variant="neutral">{timeline.timelineRows.length}</Badge>} />
                    <div className="mt-4 grid gap-3 lg:grid-cols-2">
                      {timeline.timelineRows.length > 0 ? timeline.timelineRows.map((item) => (
                        <div key={`${item.label}-${item.value}`} className="rounded-2xl border border-gray-100 bg-gray-50 p-4">
                          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gray-500">{item.label}</p>
                          <p className="mt-2 text-sm font-medium text-gray-900">{formatDateTime(String(item.value))}</p>
                          <p className="mt-1 text-xs text-gray-500">{item.meta}</p>
                        </div>
                      )) : (
                        <div className="rounded-2xl border border-dashed border-gray-200 bg-gray-50 px-4 py-6 text-sm text-gray-500">
                          Nessuna timeline disponibile per questo operatore.
                        </div>
                      )}
                    </div>
                  </article>
                </>
              ) : null}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default function OperatoriCruscottoPage() {
  return (
    <ProtectedPage
      title="Cruscotto operatori"
      description="Vista aggregata per operatore con dati da GAIA, giornaliere, rete e utilizzo mezzi."
      breadcrumb="Amministrazione"
      requiredModule="accessi"
      requiredRoles={["admin", "super_admin"]}
    >
      <OperatorCruscottoContent />
    </ProtectedPage>
  );
}
