import { formatRiordinoDate, formatRiordinoLabel } from "@/components/riordino/shared/format";
import { RiordinoStatusBadge } from "@/components/riordino/shared/status-badge";
import type { RiordinoAppeal } from "@/types/riordino";

const RESOLUTION_STATUSES = ["resolved_accepted", "resolved_rejected", "withdrawn"];

export function isOpenAppeal(appeal: RiordinoAppeal): boolean {
  return appeal.status === "open" || appeal.status === "under_review";
}

type RiordinoAppealListItemProps = {
  appeal: RiordinoAppeal;
  busy: boolean;
  resolveStatus: string | undefined;
  resolveNote: string | undefined;
  onResolveStatusChange: (value: string) => void;
  onResolveNoteChange: (value: string) => void;
  onResolve: () => void;
};

export function RiordinoAppealListItem({
  appeal,
  busy,
  resolveStatus,
  resolveNote,
  onResolveStatusChange,
  onResolveNoteChange,
  onResolve,
}: RiordinoAppealListItemProps) {
  return (
    <div className="rounded-2xl border border-gray-100 px-4 py-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-semibold text-gray-900">{appeal.appellant_name}</p>
        <RiordinoStatusBadge value={appeal.status} />
      </div>
      <p className="mt-1 text-sm text-gray-600">
        Deposito {formatRiordinoDate(appeal.filed_at)} • Termine {formatRiordinoDate(appeal.deadline_at)} • Commissione {appeal.commission_name || "—"}
      </p>
      {appeal.resolution_notes ? <p className="mt-2 text-sm text-gray-600">{appeal.resolution_notes}</p> : null}
      {isOpenAppeal(appeal) ? (
        <div className="mt-3 grid gap-2 md:grid-cols-[200px_minmax(0,1fr)_auto]">
          <select
            className="form-control"
            value={resolveStatus ?? "resolved_accepted"}
            onChange={(event) => onResolveStatusChange(event.target.value)}
          >
            {RESOLUTION_STATUSES.map((status) => (
              <option key={status} value={status}>{formatRiordinoLabel(status)}</option>
            ))}
          </select>
          <input
            className="form-control"
            placeholder="Note risoluzione"
            value={resolveNote ?? ""}
            onChange={(event) => onResolveNoteChange(event.target.value)}
          />
          <button className="btn-secondary" disabled={busy} onClick={onResolve} type="button">
            Risolvi
          </button>
        </div>
      ) : null}
    </div>
  );
}
