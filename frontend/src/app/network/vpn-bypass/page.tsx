"use client";

import { FilterPillGroup } from "@/components/network/filter-pill-group";
import { NetworkTrackingModulePage } from "@/components/network/network-tracking-module-page";

import {
  createVpnBypassExportActions,
  createVpnBypassWatchlistActions,
  useVpnBypassLoader,
  useVpnBypassState,
  useVpnBypassViews,
} from "./use-vpn-bypass-data";
import { RISK_OPTIONS, TRACKING_SCOPE_OPTIONS } from "./vpn-bypass-helpers";
import { VpnBypassAlertsPanel, VpnBypassHero, VpnBypassSubjectsColumn } from "./vpn-bypass-panels";
import { VpnBypassTrackingModal } from "./vpn-bypass-tracking-modal";
import { VpnBypassWatchlistPanel } from "./vpn-bypass-watchlist-panel";

function VpnBypassContent({ token }: { token: string }) {
  const s = useVpnBypassState();
  useVpnBypassLoader(token, s);
  const views = useVpnBypassViews(s);
  const exportActions = createVpnBypassExportActions(views);
  const watchlistActions = createVpnBypassWatchlistActions(token, s);

  return (
    <div className="page-stack">
      {s.loadError ? (
        <article className="panel-card">
          <p className="text-sm font-medium text-red-700">Console bypass non disponibile</p>
          <p className="mt-2 text-sm text-gray-600">{s.loadError}</p>
        </article>
      ) : null}

      <VpnBypassHero {...s} {...views} />

      <article className="panel-card">
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_auto] xl:items-end">
          <div className="space-y-4">
            <div>
              <p className="section-title">Triage operativo</p>
              <p className="section-copy">Riduci la vista al rischio che vuoi verificare e scegli se lavorare solo su tracked o untracked.</p>
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-gray-400">Filtro rischio</p>
                <FilterPillGroup options={RISK_OPTIONS} value={s.riskFilter} onChange={(value) => s.setRiskFilter(value as "" | "vpn" | "proxy" | "tor" | "dns")} />
              </div>
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-gray-400">Perimetro target</p>
                <FilterPillGroup
                  options={TRACKING_SCOPE_OPTIONS}
                  value={s.trackingScope}
                  onChange={(value) => s.setTrackingScope(value as "all" | "tracked" | "untracked")}
                />
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="rounded-full border border-[#D9E8DE] bg-[#F8FBF8] px-4 py-2 text-sm text-[#1D4E35]">
              {views.trackedSuspiciousSubjects.length} tracked · {views.untrackedSuspiciousSubjects.length} untracked
            </div>
            <button type="button" className="btn-secondary" onClick={exportActions.handleExportCsv} disabled={views.suspiciousSubjects.length === 0}>
              Esporta CSV
            </button>
          </div>
        </div>
      </article>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.2fr)_420px]">
        <VpnBypassSubjectsColumn {...s} {...views} />

        <aside className="space-y-4 xl:sticky xl:top-6 self-start">
          <VpnBypassAlertsPanel {...views} />

          <VpnBypassWatchlistPanel {...s} {...views} {...watchlistActions} />
        </aside>
      </div>

      {s.trackingModalSubject ? (
        <VpnBypassTrackingModal trackingModalSubject={s.trackingModalSubject} setTrackingModalSubject={s.setTrackingModalSubject} />
      ) : null}
    </div>
  );
}

export default function NetworkVpnBypassPage() {
  return (
    <NetworkTrackingModulePage
      title="VPN / Proxy Bypass"
      description="Console dedicata ai segnali di aggiramento dei blocchi osservati dal firewall."
      breadcrumb="VPN / Proxy Bypass"
    >
      {({ token }) => <VpnBypassContent token={token} />}
    </NetworkTrackingModulePage>
  );
}
