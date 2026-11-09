import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { MetricCard } from "@/components/ui/metric-card";
import { SearchIcon, ServerIcon, TruckIcon, UserIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";

import {
  displayOperatorName,
  formatBytes,
  formatDateTime,
  formatNumeric,
  formatOperatorRole,
  initialsForOperator,
  warningVariant,
  type OperatorHealthRow,
  type SelectedOperatorBundle,
} from "./operatori-cruscotto-format";
import type {
  OperatorCruscottoState,
  OperatorFilteredRows,
  SelectedOperatorMetrics,
  SelectedOperatorNetworkPeers,
} from "./use-operatori-cruscotto";

export function SectionHeading({ title, copy, aside }: { title: string; copy: string; aside: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div>
        <p className="section-title">{title}</p>
        <p className="section-copy">{copy}</p>
      </div>
      {aside}
    </div>
  );
}

export function StatTile({ label, value, meta }: { label: string; value: ReactNode; meta: ReactNode }) {
  return (
    <div className="rounded-2xl border border-gray-100 bg-gray-50 p-4 text-sm">
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gray-500">{label}</p>
      <p className="mt-2 font-medium text-gray-900">{value}</p>
      <p className="mt-1 text-gray-500">{meta}</p>
    </div>
  );
}

export function NoticeBox({ children }: { children: ReactNode }) {
  return <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">{children}</div>;
}

export function ErrorNotice({ message }: { message: string | null }) {
  return message ? <article className="panel-card border border-red-200 bg-red-50 text-sm text-red-700">{message}</article> : null;
}

function TitledList({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mt-4 rounded-2xl border border-gray-100">
      <div className="border-b border-gray-100 px-4 py-3">
        <p className="text-sm font-medium text-gray-900">{title}</p>
      </div>
      {children}
    </div>
  );
}

type OperatorListPanelProps = Pick<
  OperatorCruscottoState,
  "search" | "setSearch" | "scope" | "setScope" | "isLoading" | "selectedOperatorId" | "setSelectedOperatorId"
> &
  Pick<OperatorFilteredRows, "filteredRows">;

export function OperatorListPanel({
  search,
  setSearch,
  scope,
  setScope,
  isLoading,
  selectedOperatorId,
  setSelectedOperatorId,
  filteredRows,
}: OperatorListPanelProps) {
  return (
    <article className="panel-card min-h-[720px] xl:sticky xl:top-6">
      <SectionHeading title="Operatori" copy="Ricerca e triage rapido sugli operatori caricati." aside={<Badge variant="neutral">{filteredRows.length}</Badge>} />

      <label className="mt-4 flex items-center gap-3 rounded-2xl border border-gray-200 bg-white px-4 py-3">
        <SearchIcon className="h-4 w-4 text-gray-400" />
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Cerca nome, username, matricola, CF"
          className="w-full border-0 bg-transparent text-sm text-gray-900 outline-none placeholder:text-gray-400"
        />
      </label>

      <div className="mt-4 flex flex-wrap gap-2">
        {[
          { value: "all", label: "Tutti" },
          { value: "anomalies", label: "Con anomalie" },
          { value: "with_network", label: "Con rete" },
          { value: "with_presenze", label: "Con giornaliere" },
        ].map((item) => (
          <button
            key={item.value}
            type="button"
            onClick={() => setScope(item.value as typeof scope)}
            className={cn(
              "rounded-full border px-3 py-1.5 text-xs font-semibold transition",
              scope === item.value
                ? "border-[#1D4E35] bg-[#EAF3E8] text-[#1D4E35]"
                : "border-gray-200 bg-white text-gray-600 hover:border-gray-300 hover:text-gray-900",
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="mt-5 space-y-3 overflow-y-auto pr-1 xl:max-h-[calc(100vh-280px)]">
        {isLoading ? (
          <p className="text-sm text-gray-500">Caricamento operatori.</p>
        ) : filteredRows.length === 0 ? (
          <EmptyState icon={UserIcon} title="Nessun operatore trovato" description="Rivedi ricerca o filtri del cruscotto." />
        ) : (
          filteredRows.map((row) => (
            <OperatorListRow key={row.operator.id} row={row} selectedOperatorId={selectedOperatorId} setSelectedOperatorId={setSelectedOperatorId} />
          ))
        )}
      </div>
    </article>
  );
}

type OperatorListRowProps = Pick<OperatorCruscottoState, "selectedOperatorId" | "setSelectedOperatorId"> & {
  row: OperatorHealthRow;
};

function OperatorListRow({ row, selectedOperatorId, setSelectedOperatorId }: OperatorListRowProps) {
  return (
    <button
      type="button"
      onClick={() => setSelectedOperatorId(row.operator.id)}
      className={cn(
        "w-full rounded-[22px] border p-4 text-left transition",
        selectedOperatorId === row.operator.id
          ? "border-[#8CB39D] bg-[#f6fbf7] shadow-sm"
          : "border-gray-200 bg-white hover:border-[#c8d7cb] hover:bg-[#fbfdfb]",
      )}
    >
      <div className="flex items-start gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#EAF3E8] text-sm font-semibold text-[#1D4E35]">
          {initialsForOperator(row.operator)}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-gray-900">{displayOperatorName(row.operator)}</p>
              <p className="truncate text-xs text-gray-500">{formatOperatorRole(row.operator)}</p>
            </div>
            {row.anomalyScore > 0 ? <Badge variant="warning">{row.anomalyScore}</Badge> : <Badge variant="success">ok</Badge>}
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {row.operator.gaia_user_id ? <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700">GAIA</span> : null}
            {row.collaborator ? <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">Giornaliere</span> : null}
            {row.devices.length > 0 ? <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">Rete</span> : null}
            {(row.operator.current_fuel_cards?.length ?? 0) > 0 ? <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-medium text-violet-700">Mezzi</span> : null}
          </div>
          <p className="mt-2 line-clamp-2 text-xs text-gray-500">{row.flags[0] ?? "Nessuna anomalia immediata rilevata."}</p>
        </div>
      </div>
    </button>
  );
}

type SelectedOperatorCardProps = Pick<OperatorCruscottoState, "selectedBundle" | "presenzeAccessEnabled" | "monthBounds"> &
  Pick<SelectedOperatorMetrics, "selectedPresenzeAnomalies" | "selectedBlockedEvents" | "selectedAllowedEvents"> & {
    selectedRow: OperatorHealthRow;
  };

export function SelectedOperatorCard({
  selectedBundle,
  presenzeAccessEnabled,
  monthBounds,
  selectedPresenzeAnomalies,
  selectedBlockedEvents,
  selectedAllowedEvents,
  selectedRow,
}: SelectedOperatorCardProps) {
  return (
    <article className="panel-card border-[#d9e5dc] bg-[linear-gradient(180deg,#ffffff_0%,#f8fbf8_100%)]">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="flex h-16 w-16 items-center justify-center rounded-[22px] bg-[#EAF3E8] text-lg font-semibold text-[#1D4E35]">
            {initialsForOperator(selectedRow.operator)}
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#1D4E35]">Scheda operatore 360</p>
            <h3 className="mt-1 text-2xl font-semibold text-gray-900">{displayOperatorName(selectedRow.operator)}</h3>
            <p className="mt-1 text-sm text-gray-500">
              {formatOperatorRole(selectedRow.operator)} · WC {selectedRow.operator.wc_id}
              {selectedRow.operator.gaia_user_id ? ` · GAIA ${selectedRow.operator.gaia_user_id}` : ""}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {!selectedRow.operator.enabled ? <Badge variant="danger">Operatore disabilitato</Badge> : <Badge variant="success">Operatore attivo</Badge>}
          {selectedBundle?.gaiaUser && !selectedBundle.gaiaUser.is_active ? <Badge variant="danger">Account GAIA inattivo</Badge> : null}
          {!selectedRow.collaborator && presenzeAccessEnabled ? <Badge variant="warning">Senza mapping giornaliere</Badge> : null}
          {selectedBlockedEvents > 0 ? <Badge variant="warning">{selectedBlockedEvents} blocchi rete</Badge> : null}
        </div>
      </div>

      <div className="surface-grid mt-6">
        <MetricCard label="Login GAIA" value={selectedBundle?.gaiaUser?.login_count ?? 0} sub={selectedBundle?.gaiaUser?.last_login_at ? `Ultimo ${formatDateTime(selectedBundle.gaiaUser.last_login_at)}` : "Nessun login registrato"} />
        <MetricCard label="Anomalie giornaliere" value={selectedPresenzeAnomalies.length} sub={`Mese ${monthBounds.label}`} variant={warningVariant(selectedPresenzeAnomalies.length)} />
        <MetricCard label="Device rete" value={selectedBundle?.devices.length ?? 0} sub={`${selectedAllowedEvents} consentiti / ${selectedBlockedEvents} bloccati`} variant={warningVariant(selectedBlockedEvents)} />
        <MetricCard label="Sessioni mezzo" value={selectedBundle?.detail?.stats.usage_sessions_count ?? 0} sub={`${formatNumeric(selectedBundle?.detail?.stats.total_km_travelled, "km")} percorsi`} />
        <MetricCard label="Fuel card" value={selectedBundle?.detail?.stats.fuel_cards_count ?? 0} sub={`${formatNumeric(selectedBundle?.detail?.stats.total_liters, "L")} riforniti`} />
      </div>
    </article>
  );
}

type GaiaSummarySectionProps = Pick<OperatorCruscottoState, "gaiaAccessEnabled"> & {
  selectedBundle: SelectedOperatorBundle;
  selectedRow: OperatorHealthRow;
};

export function GaiaSummarySection({ gaiaAccessEnabled, selectedBundle, selectedRow }: GaiaSummarySectionProps) {
  return (
    <article className="panel-card">
      <SectionHeading title="Riepilogo GAIA" copy="Stato account, login e dati applicativi disponibili." aside={<UserIcon className="h-5 w-5 text-gray-400" />} />
      {gaiaAccessEnabled ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <StatTile label="Account" value={selectedBundle.gaiaUser?.username ?? "Non collegato"} meta={selectedBundle.gaiaUser?.email ?? selectedRow.operator.email ?? "—"} />
          <StatTile label="Ultimo login" value={formatDateTime(selectedBundle.gaiaUser?.last_login_at)} meta={selectedBundle.gaiaUser?.last_login_ip ? `IP ${selectedBundle.gaiaUser.last_login_ip}` : "IP non disponibile"} />
          <div className="rounded-2xl border border-gray-100 bg-gray-50 p-4 text-sm">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gray-500">Permessi</p>
            <p className="mt-2 font-medium text-gray-900">
              {selectedBundle.gaiaUser
                ? selectedBundle.gaiaUser.enabled_modules.join(", ") || "Nessun modulo"
                : "Nessun utente GAIA"}
            </p>
          </div>
          <StatTile label="Profilo" value={selectedBundle.gaiaUser?.full_name ?? displayOperatorName(selectedRow.operator)} meta={selectedBundle.gaiaUser?.is_active ? "Attivo" : "Non attivo"} />
        </div>
      ) : (
        <NoticeBox>Il tuo profilo non ha accesso al modulo Accessi: il riepilogo sessioni GAIA non e disponibile.</NoticeBox>
      )}
    </article>
  );
}

type NetworkSectionProps = Pick<OperatorCruscottoState, "networkAccessEnabled"> &
  Pick<SelectedOperatorMetrics, "selectedAllowedEvents" | "selectedBlockedEvents" | "selectedBytes"> &
  Pick<SelectedOperatorNetworkPeers, "topNetworkPeers"> & {
    selectedBundle: SelectedOperatorBundle;
  };

export function NetworkSection({
  networkAccessEnabled,
  selectedAllowedEvents,
  selectedBlockedEvents,
  selectedBytes,
  topNetworkPeers,
  selectedBundle,
}: NetworkSectionProps) {
  return (
    <article className="panel-card">
      <SectionHeading title="Rete e navigazione" copy="Dispositivi assegnati, traffico recente e peer principali." aside={<ServerIcon className="h-5 w-5 text-gray-400" />} />
      {networkAccessEnabled ? selectedBundle.devices.length > 0 ? (
        <>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <StatTile label="Device" value={selectedBundle.devices.length} meta={<>{selectedAllowedEvents} eventi consentiti</>} />
            <StatTile label="Traffico" value={formatBytes(selectedBytes)} meta={<>{selectedBlockedEvents} eventi bloccati</>} />
          </div>

          <TitledList title="Dispositivi assegnati">
            <div className="divide-y divide-gray-100">
              {selectedBundle.devices.slice(0, 6).map((device) => (
                <div key={device.id} className="grid gap-2 px-4 py-3 sm:grid-cols-[1fr_auto]">
                  <div>
                    <p className="text-sm font-medium text-gray-900">{device.resolved_label}</p>
                    <p className="mt-1 text-xs text-gray-500">{device.ip_address} · {device.operating_system || device.device_type || "Tipo non rilevato"}</p>
                  </div>
                  <div className="text-right text-xs text-gray-600">
                    <p>{device.traffic_summary?.total_events ?? 0} eventi</p>
                    <p>{device.traffic_summary?.blocked_events ?? 0} bloccati</p>
                  </div>
                </div>
              ))}
            </div>
          </TitledList>

          <TitledList title="Peer / domini principali">
            <div className="divide-y divide-gray-100">
              {topNetworkPeers.length > 0 ? topNetworkPeers.map((item) => (
                <div key={item.label} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                  <div>
                    <p className="font-medium text-gray-900">{item.label}</p>
                    <p className="mt-1 text-xs text-gray-500">{formatBytes(item.bytes)}</p>
                  </div>
                  <Badge variant="info">{item.count} eventi</Badge>
                </div>
              )) : (
                <div className="px-4 py-6 text-sm text-gray-500">Nessun peer rilevante disponibile.</div>
              )}
            </div>
          </TitledList>
        </>
      ) : (
        <NoticeBox>Nessun dispositivo rete assegnato a questo operatore.</NoticeBox>
      ) : (
        <NoticeBox>Il tuo profilo non ha accesso al modulo Rete.</NoticeBox>
      )}
    </article>
  );
}

export function VehiclesSection({ selectedBundle }: { selectedBundle: SelectedOperatorBundle }) {
  return (
    <article className="panel-card">
      <SectionHeading title="Mezzi e carburante" copy="Sessioni mezzo, rifornimenti e carte correnti dal dominio Operazioni." aside={<TruckIcon className="h-5 w-5 text-gray-400" />} />
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <StatTile label="Sessioni mezzo" value={selectedBundle.detail.stats.usage_sessions_count ?? 0} meta={<>Totale km {formatNumeric(selectedBundle.detail.stats.total_km_travelled, "km")}</>} />
        <StatTile label="Rifornimenti" value={selectedBundle.detail.stats.fuel_logs_count ?? 0} meta={<>Totale litri {formatNumeric(selectedBundle.detail.stats.total_liters, "L")}</>} />
      </div>

      <TitledList title="Fuel card correnti">
        <div className="flex flex-wrap gap-2 px-4 py-4">
          {selectedBundle.detail.current_fuel_cards.length ? selectedBundle.detail.current_fuel_cards.map((card) => (
            <span key={card.id} className="rounded-full border border-[#d5e2d8] bg-[#f8fbf8] px-3 py-1 text-xs font-semibold text-[#1D4E35]">
              {card.codice || card.pan}
            </span>
          )) : <p className="text-sm text-gray-500">Nessuna fuel card assegnata.</p>}
        </div>
      </TitledList>

      <TitledList title="Ultime sessioni e rifornimenti">
        <div className="divide-y divide-gray-100">
          {[...selectedBundle.detail.recent_usage_sessions.slice(0, 3).map((item) => ({
            id: `session-${item.id}`,
            title: item.vehicle_label,
            meta: `Sessione mezzo · ${formatDateTime(item.started_at)}`,
            extra: `${formatNumeric(item.km_travelled, "km")} · ${item.status}`,
          })), ...selectedBundle.detail.recent_fuel_logs.slice(0, 3).map((item) => ({
            id: `fuel-${item.id}`,
            title: item.vehicle_label,
            meta: `Rifornimento · ${formatDateTime(item.fueled_at)}`,
            extra: `${formatNumeric(item.liters, "L")} · ${item.station_name || "stazione n/d"}`,
          }))].slice(0, 6).map((item) => (
            <div key={item.id} className="px-4 py-3 text-sm">
              <p className="font-medium text-gray-900">{item.title}</p>
              <p className="mt-1 text-xs text-gray-500">{item.meta}</p>
              <p className="mt-1 text-xs text-gray-600">{item.extra}</p>
            </div>
          ))}
          {selectedBundle.detail.recent_usage_sessions.length === 0 &&
          selectedBundle.detail.recent_fuel_logs.length === 0 ? (
            <div className="px-4 py-6 text-sm text-gray-500">Nessun dato mezzi disponibile.</div>
          ) : null}
        </div>
      </TitledList>
    </article>
  );
}
