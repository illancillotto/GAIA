"use client";

import { useAppShellContext } from "@/components/layout/app-shell-context";
import { AlertCard, type AlertCardProps, type AlertVerificationStatus, isBypassCaseAlert } from "@/components/network/network-alert-card";
import { NetworkModulePage } from "@/components/network/network-module-page";
import {
  createNetworkAlertActions,
  type KpiTarget,
  type NetworkAlertsData,
  useNetworkAlertsData,
} from "@/components/network/use-network-alerts-data";
import { EmptyState } from "@/components/ui/empty-state";
import { AlertTriangleIcon } from "@/components/ui/icons";
import { canAccessNetworkTracking } from "@/lib/network-tracking-access";
import type { NetworkAlert } from "@/types/api";


type AlertBucketProps = Omit<AlertCardProps, "alert"> & {
  alerts: NetworkAlert[];
  emptyTitle: string;
  emptyDescription: string;
};

function AlertCardList({ alerts, emptyTitle, emptyDescription, ...cardProps }: AlertBucketProps) {
  if (alerts.length === 0) {
    return (
      <EmptyState
        icon={AlertTriangleIcon}
        title={emptyTitle}
        description={emptyDescription}
      />
    );
  }

  return (
    <div className="space-y-4">
      {alerts.map((alert) => (
        <AlertCard key={alert.id} alert={alert} {...cardProps} />
      ))}
    </div>
  );
}

type AlertBucketSectionProps = AlertBucketProps & {
  title: string;
  description: string;
  countClassName: string;
};

function AlertBucketSection({ title, description, countClassName, ...listProps }: AlertBucketSectionProps) {
  return (
    <section className="space-y-4">
      <article className="panel-card">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="section-title">{title}</p>
            <p className="section-copy">{description}</p>
          </div>
          <span className={countClassName}>
            {listProps.alerts.length}
          </span>
        </div>
      </article>
      <AlertCardList {...listProps} />
    </section>
  );
}


// Gli alert VPN / proxy bypass e ARP sono riservati ad admin e super_admin (decisione B2):
// per gli altri ruoli il backend non li restituisce e i KPI dedicati non vengono resi.
function VpnBypassCaseKpis({ alerts, onSelect }: { alerts: NetworkAlert[]; onSelect: (target: KpiTarget) => void }) {
  const { currentUser } = useAppShellContext();
  if (!canAccessNetworkTracking(currentUser)) {
    return null;
  }

  const vpnBypassAlerts = alerts.filter(isBypassCaseAlert);
  const unassignedVpnBypassAlerts = vpnBypassAlerts.filter((alert) => alert.assigned_to_user_id === null);
  const investigatingVpnBypassAlerts = vpnBypassAlerts.filter((alert) => alert.verification_status === "investigating");
  const confirmedVpnBypassAlerts = vpnBypassAlerts.filter((alert) => alert.verification_status === "confirmed");
  const falsePositiveVpnBypassAlerts = vpnBypassAlerts.filter((alert) => alert.verification_status === "false_positive");

  return (
    <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      <button
        type="button"
        className="panel-card text-left transition hover:-translate-y-0.5 hover:shadow-md bg-[linear-gradient(135deg,#FFF8E6_0%,#FFFFFF_100%)]"
        onClick={() => onSelect("unassigned")}
      >
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-amber-700">Da assegnare</p>
        <p className="mt-3 text-3xl font-semibold text-gray-900">{unassignedVpnBypassAlerts.length}</p>
        <p className="mt-2 text-sm text-gray-600">Casi bypass ancora senza owner operativo.</p>
      </button>
      <button
        type="button"
        className="panel-card text-left transition hover:-translate-y-0.5 hover:shadow-md bg-[linear-gradient(135deg,#EEF7F1_0%,#FFFFFF_100%)]"
        onClick={() => onSelect("investigating")}
      >
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-700">In Investigating</p>
        <p className="mt-3 text-3xl font-semibold text-gray-900">{investigatingVpnBypassAlerts.length}</p>
        <p className="mt-2 text-sm text-gray-600">Verifiche aperte su possibili tentativi di bypass.</p>
      </button>
      <button
        type="button"
        className="panel-card text-left transition hover:-translate-y-0.5 hover:shadow-md bg-[linear-gradient(135deg,#FDECEC_0%,#FFFFFF_100%)]"
        onClick={() => onSelect("confirmed")}
      >
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-rose-700">Confirmed</p>
        <p className="mt-3 text-3xl font-semibold text-gray-900">{confirmedVpnBypassAlerts.length}</p>
        <p className="mt-2 text-sm text-gray-600">Casi confermati come uso sospetto o bypass reale.</p>
      </button>
      <button
        type="button"
        className="panel-card text-left transition hover:-translate-y-0.5 hover:shadow-md bg-[linear-gradient(135deg,#F3F4F6_0%,#FFFFFF_100%)]"
        onClick={() => onSelect("false_positive")}
      >
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-700">False Positive</p>
        <p className="mt-3 text-3xl font-semibold text-gray-900">{falsePositiveVpnBypassAlerts.length}</p>
        <p className="mt-2 text-sm text-gray-600">Segnalazioni archiviate come rumore o traffico atteso.</p>
      </button>
    </section>
  );
}

function AlertFilters({
  search,
  setSearch,
  severityFilter,
  setSeverityFilter,
  typeFilter,
  setTypeFilter,
  availableAlertTypes,
  verificationFilter,
  setVerificationFilter,
  assigneeFilter,
  setAssigneeFilter,
  assignees,
}: NetworkAlertsData) {
  return (
    <article className="panel-card">
      <div className="mb-4">
        <p className="section-title">Filtri alert</p>
        <p className="section-copy">Filtra gli eventi per tipo, severità o testo e separa ciò che richiede azione da ciò che è già stato chiuso.</p>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-[minmax(0,1.3fr)_180px_220px_220px_220px]">
        <input
          className="form-control"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Cerca per titolo, messaggio o tipo alert"
        />
        <select className="form-control" value={severityFilter} onChange={(event) => setSeverityFilter(event.target.value)}>
          <option value="">Tutte le severità</option>
          <option value="warning">Warning</option>
          <option value="danger">Danger</option>
          <option value="info">Info</option>
        </select>
        <select className="form-control" value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)}>
          <option value="">Tutti i tipi</option>
          {availableAlertTypes.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
        <select className="form-control" value={verificationFilter} onChange={(event) => setVerificationFilter(event.target.value as "" | AlertVerificationStatus)}>
          <option value="">Tutte le verifiche</option>
          <option value="pending">pending</option>
          <option value="investigating">investigating</option>
          <option value="confirmed">confirmed</option>
          <option value="false_positive">false_positive</option>
          <option value="tolerated">tolerated</option>
        </select>
        <select className="form-control" value={assigneeFilter} onChange={(event) => setAssigneeFilter(event.target.value)}>
          <option value="">Tutti gli owner</option>
          <option value="unassigned">Non assegnati</option>
          {assignees.map((assignee) => (
            <option key={assignee.id} value={String(assignee.id)}>
              {assignee.full_name || assignee.username}
            </option>
          ))}
        </select>
      </div>
    </article>
  );
}

function AlertsContent({ token }: { token: string }) {
  const alertsData = useNetworkAlertsData(token);
  const actions = createNetworkAlertActions(token, alertsData);

  const normalizedSearch = alertsData.search.trim().toLowerCase();
  const fieldFilters = [
    [alertsData.severityFilter, "severity"],
    [alertsData.typeFilter, "alert_type"],
    [alertsData.verificationFilter, "verification_status"],
  ] as const;
  // assigned_to_user_id e number | null: String(id ?? "") e "" solo per gli alert non assegnati.
  const expectedAssignee = alertsData.assigneeFilter === "unassigned" ? "" : alertsData.assigneeFilter;
  const filteredAlerts = alertsData.alerts.filter((alert) => {
    if (fieldFilters.some(([value, field]) => value && alert[field] !== value)) {
      return false;
    }
    if (alertsData.assigneeFilter && String(alert.assigned_to_user_id ?? "") !== expectedAssignee) {
      return false;
    }
    if (!normalizedSearch) {
      return true;
    }
    const haystack = [alert.title, alert.message, alert.alert_type, alert.severity]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return haystack.includes(normalizedSearch);
  });

  const activeAlerts = filteredAlerts.filter((alert) => alert.status === "open");
  const archivedAlerts = filteredAlerts.filter((alert) => alert.status === "resolved");
  const alertCardProps: Omit<AlertCardProps, "alert"> = {
    pendingAlertId: alertsData.pendingAlertId,
    assignees: alertsData.assignees,
    draftAssignments: alertsData.draftAssignments,
    draftVerificationStatuses: alertsData.draftVerificationStatuses,
    draftNotes: alertsData.draftNotes,
    onAlertUpdate: (alertId, payload) => void actions.handleAlertUpdate(alertId, payload),
    onDraftAssignmentChange: actions.handleDraftAssignmentChange,
    onDraftVerificationStatusChange: actions.handleDraftVerificationStatusChange,
    onDraftNotesChange: actions.handleDraftNotesChange,
  };

  return (
    <div className="page-stack">
      {alertsData.loadError ? (
        <article className="panel-card">
          <p className="text-sm font-medium text-red-700">Alert non disponibili</p>
          <p className="mt-2 text-sm text-gray-600">{alertsData.loadError}</p>
        </article>
      ) : null}

      <VpnBypassCaseKpis alerts={filteredAlerts} onSelect={actions.applyKpiFilter} />

      <AlertFilters {...alertsData} />

      <div className="grid gap-6 xl:grid-cols-2">
        <AlertBucketSection
          title="Alert in corso"
          description="Eventi aperti che richiedono una decisione operativa."
          countClassName="rounded-full bg-red-50 px-2.5 py-1 text-xs font-medium text-red-600"
          alerts={activeAlerts}
          emptyTitle="Nessun alert in corso"
          emptyDescription="Non ci sono eventi aperti con i filtri correnti."
          {...alertCardProps}
        />

        <AlertBucketSection
          title="Archiviati"
          description="Alert risolti e chiusi, mantenuti come storico operativo."
          countClassName="rounded-full bg-green-50 px-2.5 py-1 text-xs font-medium text-green-700"
          alerts={archivedAlerts}
          emptyTitle="Nessun alert archiviato"
          emptyDescription="Non ci sono alert risolti con i filtri correnti."
          {...alertCardProps}
        />
      </div>
    </div>
  );
}

export default function NetworkAlertsPage() {
  return (
    <NetworkModulePage
      title="Alert"
      description="Elenco degli eventi generati per dispositivi sconosciuti o conosciuti ma assenti a lungo dalla rete."
      breadcrumb="Alert"
    >
      {({ token }) => <AlertsContent token={token} />}
    </NetworkModulePage>
  );
}
