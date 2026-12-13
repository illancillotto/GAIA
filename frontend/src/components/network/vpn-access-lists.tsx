import { FilterPillGroup } from "@/components/network/filter-pill-group";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { ShieldIcon, UserIcon } from "@/components/ui/icons";
import type { NetworkVpnAccessDevice, NetworkVpnAccessSession, NetworkVpnDeviceStatus } from "@/types/api";

const SESSION_EVENT_OPTIONS = [
  { value: "", label: "Tutte" },
  { value: "login_allowed", label: "Consentite" },
  { value: "login_blocked", label: "Bloccate" },
] as const;

const DEVICE_ACTIONS = [
  { status: "active", label: "Attiva", danger: false },
  { status: "blocked", label: "Blocca", danger: false },
  { status: "revoked", label: "Revoca", danger: true },
] as const;

function formatDateTime(value: string | null | undefined): string {
  if (!value) {
    return "n/d";
  }
  return new Date(value).toLocaleString("it-IT");
}

function statusBadgeVariant(status: NetworkVpnDeviceStatus): "success" | "danger" | "warning" | "neutral" {
  if (status === "active") return "success";
  if (status === "blocked") return "warning";
  if (status === "revoked") return "danger";
  return "neutral";
}

export function statusLabel(status: NetworkVpnDeviceStatus): string {
  if (status === "active") return "Attivo";
  if (status === "blocked") return "Bloccato";
  if (status === "revoked") return "Revocato";
  return status;
}

function sessionEventLabel(eventType: string): string {
  if (eventType === "login_allowed") return "Login consentito";
  if (eventType === "login_blocked") return "Login bloccato";
  return eventType;
}

function shortHash(value: string | null | undefined): string {
  if (!value) {
    return "n/d";
  }
  return value.length > 12 ? `${value.slice(0, 12)}…` : value;
}

type VpnDeviceListProps = {
  devices: NetworkVpnAccessDevice[];
  busyDeviceId: number | null;
  onStatusChange: (device: NetworkVpnAccessDevice, status: NetworkVpnDeviceStatus) => Promise<void>;
};

export function VpnDeviceList({ devices, busyDeviceId, onStatusChange }: VpnDeviceListProps) {
  return (
    <article className="panel-card">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold text-gray-950">Dispositivi autorizzati</h3>
          <p className="mt-1 text-sm text-gray-600">Ogni device attivo viene conteggiato nel limite utente.</p>
        </div>
        <Badge variant="info">{devices.length} visibili</Badge>
      </div>

      {devices.length === 0 ? (
        <EmptyState icon={ShieldIcon} title="Nessun dispositivo VPN" description="Non ci sono dispositivi nel filtro corrente." />
      ) : (
        <div className="divide-y divide-gray-100">
          {devices.map((device) => (
            <div key={device.id} className="grid gap-4 py-4 lg:grid-cols-[minmax(0,1fr)_auto]">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="font-semibold text-gray-950">{device.display_name || `Dispositivo #${device.id}`}</h4>
                  <Badge variant={statusBadgeVariant(device.status)}>{statusLabel(device.status)}</Badge>
                </div>
                <dl className="mt-3 grid gap-2 text-sm text-gray-600 sm:grid-cols-2">
                  <Detail label="User ID" value={String(device.user_id)} />
                  <Detail label="Ultimo IP" value={device.last_client_ip || "n/d"} />
                  <Detail label="Client device ID" value={shortHash(device.client_device_id)} />
                  <Detail label="Fingerprint" value={shortHash(device.device_fingerprint)} />
                  <Detail label="Primo accesso" value={formatDateTime(device.first_seen_at)} />
                  <Detail label="Ultimo accesso" value={formatDateTime(device.last_seen_at)} />
                </dl>
                {device.user_agent_sample ? (
                  <p className="mt-3 line-clamp-2 text-xs text-gray-500">{device.user_agent_sample}</p>
                ) : null}
              </div>
              <div className="flex flex-wrap items-start gap-2 lg:justify-end">
                {DEVICE_ACTIONS.map((action) => (
                  <StatusButton
                    key={action.status}
                    action={action}
                    device={device}
                    disabled={busyDeviceId === device.id || device.status === action.status}
                    onStatusChange={onStatusChange}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </article>
  );
}

type VpnSessionListProps = {
  sessions: NetworkVpnAccessSession[];
  sessionsTotal: number;
  totalBadgeVariant: "warning" | "neutral";
  eventFilter: string;
  onEventFilterChange: (value: string) => void;
};

export function VpnSessionList({ sessions, sessionsTotal, totalBadgeVariant, eventFilter, onEventFilterChange }: VpnSessionListProps) {
  return (
    <article className="panel-card">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold text-gray-950">Sessioni e blocchi</h3>
          <p className="mt-1 text-sm text-gray-600">Audit applicativo generato al login GAIA.</p>
        </div>
        <Badge variant={totalBadgeVariant}>{sessionsTotal} totali</Badge>
      </div>

      <div className="mb-4">
        <FilterPillGroup options={SESSION_EVENT_OPTIONS} value={eventFilter} onChange={onEventFilterChange} />
      </div>

      {sessions.length === 0 ? (
        <EmptyState icon={UserIcon} title="Nessuna sessione VPN" description="Non ci sono sessioni nel filtro corrente." />
      ) : (
        <div className="space-y-3">
          {sessions.map((session) => (
            <div key={session.id} className="rounded-xl border border-gray-100 bg-gray-50 px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Badge variant={session.event_type === "login_blocked" ? "danger" : "success"}>
                  {sessionEventLabel(session.event_type)}
                </Badge>
                <span className="text-xs text-gray-500">{formatDateTime(session.observed_at)}</span>
              </div>
              <p className="mt-2 text-sm font-medium text-gray-950">{session.username || `User #${session.user_id ?? "n/d"}`}</p>
              <p className="mt-1 text-xs text-gray-500">
                IP {session.client_ip || "n/d"} · Device {session.device_id ?? "non registrato"}
              </p>
              {session.blocked_reason ? (
                <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                  Motivo blocco: {session.blocked_reason}
                </p>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </article>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-gray-400">{label}</dt>
      <dd className="mt-0.5 break-all text-gray-800">{value}</dd>
    </div>
  );
}

type StatusButtonProps = {
  action: (typeof DEVICE_ACTIONS)[number];
  device: NetworkVpnAccessDevice;
  disabled: boolean;
  onStatusChange: (device: NetworkVpnAccessDevice, status: NetworkVpnDeviceStatus) => Promise<void>;
};

function StatusButton({ action, device, disabled, onStatusChange }: StatusButtonProps) {
  function handleClick() {
    void onStatusChange(device, action.status);
  }
  return (
    <button
      className={
        action.danger
          ? "rounded-full bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60"
          : "btn-secondary"
      }
      disabled={disabled}
      type="button"
      onClick={handleClick}
    >
      {action.label}
    </button>
  );
}
