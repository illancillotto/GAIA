import Link from "next/link";

import { NetworkStatusBadge } from "@/components/network/network-status-badge";
import type { NetworkAlert, NetworkAssignedUserSummary } from "@/types/api";

export type AlertVerificationStatus =
  | "pending"
  | "investigating"
  | "confirmed"
  | "false_positive"
  | "tolerated";

export type AlertCardProps = {
  alert: NetworkAlert;
  pendingAlertId: number | null;
  assignees: NetworkAssignedUserSummary[];
  draftAssignments: Record<number, string>;
  draftVerificationStatuses: Record<number, AlertVerificationStatus>;
  draftNotes: Record<number, string>;
  onAlertUpdate: (alertId: number, payload: { status?: "resolved" | "ignored"; assigned_to_user_id?: number | null; verification_status?: AlertVerificationStatus; verification_notes?: string | null }) => void;
  onDraftAssignmentChange: (alertId: number, value: string) => void;
  onDraftVerificationStatusChange: (alertId: number, value: AlertVerificationStatus) => void;
  onDraftNotesChange: (alertId: number, value: string) => void;
};

export function isBypassCaseAlert(alert: NetworkAlert) {
  return alert.alert_type === "VPN_BYPASS_SUSPECTED"
    || alert.alert_type === "VPN_BYPASS_TRANSIENT_DEVICE"
    || alert.alert_type === "ARP_EPHEMERAL_DEVICE"
    || alert.alert_type === "ARP_MAC_CHANGE_SUSPECTED"
    || alert.alert_type === "ARP_IP_ROTATION_SUSPECTED";
}

function AlertCaseManagement({
  alert,
  pendingAlertId,
  assignees,
  draftAssignments,
  draftVerificationStatuses,
  draftNotes,
  onAlertUpdate,
  onDraftAssignmentChange,
  onDraftVerificationStatusChange,
  onDraftNotesChange,
}: AlertCardProps) {
  const verificationStatus = draftVerificationStatuses[alert.id] ?? alert.verification_status;
  const verificationNotes = draftNotes[alert.id] ?? alert.verification_notes ?? "";

  return (
    <div className="mt-4 grid gap-3 rounded-2xl border border-[#E6F0EA] bg-[#FAFCFA] p-4 md:grid-cols-2">
      <label className="text-sm text-gray-700">
        Assegnatario
        <select className="form-control mt-1" value={draftAssignments[alert.id] ?? String(alert.assigned_to_user_id ?? "")} onChange={(event) => onDraftAssignmentChange(alert.id, event.target.value)}>
          <option value="">Non assegnato</option>
          {assignees.map((assignee) => (
            <option key={assignee.id} value={String(assignee.id)}>
              {assignee.full_name || assignee.username}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm text-gray-700">
        Classificazione
        <select
          className="form-control mt-1"
          value={verificationStatus}
          onChange={(event) => onDraftVerificationStatusChange(alert.id, event.target.value as AlertVerificationStatus)}
        >
          <option value="pending">pending</option>
          <option value="investigating">investigating</option>
          <option value="confirmed">confirmed</option>
          <option value="false_positive">false_positive</option>
          <option value="tolerated">tolerated</option>
        </select>
      </label>
      <label className="md:col-span-2 text-sm text-gray-700">
        Note verifica
        <textarea
          className="form-control mt-1 min-h-[88px]"
          value={verificationNotes}
          onChange={(event) => onDraftNotesChange(alert.id, event.target.value)}
          placeholder="Esito verifica, motivo del falso positivo o decisione di tolleranza."
        />
      </label>
      <div className="md:col-span-2 flex justify-end">
        <button
          type="button"
          className="btn-secondary"
          disabled={pendingAlertId === alert.id}
          onClick={() =>
            onAlertUpdate(alert.id, {
              assigned_to_user_id: draftAssignments[alert.id] ? Number(draftAssignments[alert.id]) : null,
              verification_status: verificationStatus,
              verification_notes: verificationNotes,
            })
          }
        >
          Salva gestione caso
        </button>
      </div>
    </div>
  );
}

export function AlertCard(props: AlertCardProps) {
  const { alert, pendingAlertId, onAlertUpdate } = props;
  const owner = alert.assigned_to_full_name || alert.assigned_to_username;

  return (
    <article className="panel-card">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-gray-900">{alert.title}</p>
          <p className="mt-1 text-sm text-gray-500">{alert.message || "Nessun dettaglio ulteriore."}</p>
        </div>
        <div className="flex items-center gap-2">
          <NetworkStatusBadge status={alert.severity} />
          <NetworkStatusBadge status={alert.status} />
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-gray-400">
        <span>Tipo: {alert.alert_type}</span>
        <span>Creato: {new Date(alert.created_at).toLocaleString("it-IT")}</span>
        {owner ? <span>Owner: {owner}</span> : null}
        <span>Verifica: {alert.verification_status}</span>
        {alert.status === "open" ? (
          <>
            <button
              type="button"
              className="font-medium text-[#1D4E35]"
              disabled={pendingAlertId === alert.id}
              onClick={() => onAlertUpdate(alert.id, { status: "resolved" })}
            >
              Segna risolto
            </button>
            <button
              type="button"
              className="font-medium text-gray-500"
              disabled={pendingAlertId === alert.id}
              onClick={() => onAlertUpdate(alert.id, { status: "ignored" })}
            >
              Ignora
            </button>
          </>
        ) : null}
        {alert.scan_id ? (
          <Link href={`/network/scans/${alert.scan_id}`} className="font-medium text-[#1D4E35]">
            Snapshot #{alert.scan_id}
          </Link>
        ) : null}
      </div>
      {isBypassCaseAlert(alert) ? <AlertCaseManagement {...props} /> : null}
    </article>
  );
}
