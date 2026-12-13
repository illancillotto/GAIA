import { ElaborazioneOperationMessage } from "@/components/elaborazioni/operation-message";
import { BatchStatisticsInline } from "@/components/elaborazioni/batch-statistics";
import { ElaborazioneStatusBadge } from "@/components/elaborazioni/status-badge";
import { formatDateTime } from "@/lib/presentation";
import type { ElaborazioneBatch, ElaborazioneBatchDetail } from "@/types/api";

function getActionClassName(disabled = false): string {
  return [
    "inline-flex items-center rounded-full border px-3 py-1.5 text-xs font-semibold transition",
    disabled
      ? "cursor-not-allowed border-gray-200 bg-gray-100 text-gray-400"
      : "border-[#cfe0d5] bg-[#f3f8f4] text-[#1D4E35] hover:border-[#1D4E35] hover:bg-[#e8f2eb]",
  ].join(" ");
}

function isReleasedBatch(batch: ElaborazioneBatch): boolean {
  return batch.status === "cancelled" && batch.current_operation === "Release requested by user" && batch.skipped_items > 0;
}

type RecentBatchActionButtonProps = {
  busy: boolean;
  busyLabel: string;
  label: string;
  onClick: () => void;
};

function RecentBatchActionButton({ busy, busyLabel, label, onClick }: RecentBatchActionButtonProps) {
  return (
    <button
      className={getActionClassName(busy)}
      disabled={busy}
      onClick={onClick}
      type="button"
    >
      {busy ? busyLabel : label}
    </button>
  );
}

type RecentBatchRowProps = {
  batch: ElaborazioneBatch;
  detail: ElaborazioneBatchDetail | undefined;
  startBusy: boolean;
  retryBusy: boolean;
  onOpen: (batchId: string) => void;
  onStart: (batch: ElaborazioneBatch) => Promise<void>;
  onRetry: (batch: ElaborazioneBatch) => Promise<void>;
};

export function RecentBatchRow({ batch, detail, startBusy, retryBusy, onOpen, onStart, onRetry }: RecentBatchRowProps) {
  return (
    <tr>
      <td className="font-medium text-gray-900">{batch.name ?? batch.id}</td>
      <td><ElaborazioneStatusBadge status={batch.status} /></td>
      <td>{batch.total_items}</td>
      <td><div className="flex flex-wrap gap-2 text-xs text-gray-600">
          <span>ok {batch.completed_items}</span>
          <span>ko {batch.failed_items}</span>
          {batch.not_found_items > 0 ? <span>n.d. {batch.not_found_items}</span> : null}
          {batch.skipped_items > 0 ? <span>skip {batch.skipped_items}</span> : null}
        </div><div className="mt-2"><BatchStatisticsInline statistics={detail?.statistics} /></div>
      </td>
      <td><ElaborazioneOperationMessage value={batch.current_operation} /></td>
      <td>{formatDateTime(batch.created_at)}</td>
      <td>
        <div className="flex flex-wrap items-center gap-3">
          <button
            className={getActionClassName()}
            onClick={() => onOpen(batch.id)}
            type="button"
          >
            Apri
          </button>
          {isReleasedBatch(batch) ? (
            <RecentBatchActionButton
              busy={startBusy}
              busyLabel="Ripresa..."
              label="Riprendi"
              onClick={() => void onStart(batch)}
            />
          ) : null}
          {batch.current_operation === "Retry queued" || (batch.status === "failed" && batch.failed_items > 0) ? (
            <RecentBatchActionButton
              busy={retryBusy}
              busyLabel="Riprovo..."
              label="Riprova"
              onClick={() => void onRetry(batch)}
            />
          ) : null}
        </div>
      </td>
    </tr>
  );
}
