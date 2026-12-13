import { CatastoOperationMessage } from "@/components/catasto/operation-message";
import { CatastoHero, CatastoMiniStat, CatastoNoticeCard, CatastoPanelHeader } from "@/components/catasto/module-chrome";
import { CatastoStatusBadge } from "@/components/catasto/status-badge";
import { FolderIcon, RefreshIcon } from "@/components/ui/icons";
import { formatDateTime } from "@/lib/presentation";
import type { ElaborazioneBatchDetail } from "@/types/api";

type BatchRequest = ElaborazioneBatchDetail["requests"][number];

export function subalternoSuffix(subalterno: BatchRequest["subalterno"]): string {
  return subalterno ? ` Sub.${subalterno}` : "";
}

function BatchHeroStats({
  batch,
  activeCaptchaRequest,
}: {
  batch: ElaborazioneBatchDetail | null;
  activeCaptchaRequest: BatchRequest | null;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-4">
      <CatastoMiniStat eyebrow="Stato" value={batch?.status ?? "Caricamento"} description={batch?.current_operation ?? "Recupero stato batch"} tone={batch?.status === "completed" ? "success" : batch?.status === "failed" ? "warning" : "default"} />
      <CatastoMiniStat eyebrow="Totale" value={batch?.total_items ?? 0} description="Righe inserite nel lotto." />
      <CatastoMiniStat eyebrow="Completate" value={batch?.completed_items ?? 0} description={`${batch?.failed_items ?? 0} fallite · ${batch?.skipped_items ?? 0} saltate`} tone={(batch?.completed_items ?? 0) > 0 ? "success" : "default"} />
      <CatastoMiniStat eyebrow="CAPTCHA" value={activeCaptchaRequest ? "Aperto" : "Nessuno"} description="Richieste manuali ancora da risolvere per il worker." tone={activeCaptchaRequest ? "warning" : "default"} />
    </div>
  );
}

export function BatchDetailHero({
  batch,
  error,
  activeCaptchaRequest,
}: {
  batch: ElaborazioneBatchDetail | null;
  error: string | null;
  activeCaptchaRequest: BatchRequest | null;
}) {
  return (
    <CatastoHero
      badge={
        <>
          <FolderIcon className="h-3.5 w-3.5" />
          Dettaglio batch
        </>
      }
      title={batch?.name ?? "Monitor realtime del batch Catasto"}
      description="Lo stream websocket mantiene questa vista aggiornata su stato righe, operazioni correnti e richieste CAPTCHA che richiedono intervento manuale."
      actions={
        error ? (
          <CatastoNoticeCard title="Errore batch" description={error} tone="danger" />
        ) : activeCaptchaRequest ? (
          <CatastoNoticeCard
            title="Intervento richiesto"
            description={`CAPTCHA aperto per ${activeCaptchaRequest.comune} · Fg.${activeCaptchaRequest.foglio} Part.${activeCaptchaRequest.particella}.`}
            tone="warning"
          />
        ) : (
          <CatastoNoticeCard
            title="Canale realtime"
            description="Ogni aggiornamento ricevuto dal websocket forza un refresh del dettaglio batch."
          />
        )
      }
    >
      <BatchHeroStats batch={batch} activeCaptchaRequest={activeCaptchaRequest} />
    </CatastoHero>
  );
}

function BatchActionButton({
  busy,
  busyLabel,
  disabled,
  label,
  onClick,
}: {
  busy: boolean;
  busyLabel: string;
  disabled: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      className="btn-secondary"
      disabled={disabled}
      onClick={onClick}
      type="button"
    >
      {busy ? busyLabel : label}
    </button>
  );
}

function BatchRequestsTable({ batch }: { batch: ElaborazioneBatchDetail }) {
  return (
    <table className="data-table">
      <thead>
        <tr>
          <th>Riga</th>
          <th>Comune</th>
          <th>Riferimento</th>
          <th>Stato</th>
          <th>Operazione</th>
          <th>Errore</th>
        </tr>
      </thead>
      <tbody>
        {batch.requests.map((request) => (
          <tr key={request.id}>
            <td>{request.row_index}</td>
            <td>{request.comune}</td>
            <td>
              Fg.{request.foglio} Part.{request.particella}
              {subalternoSuffix(request.subalterno)}
              <br />
              <span className="text-xs text-gray-400">{request.tipo_visura}</span>
            </td>
            <td><CatastoStatusBadge status={request.status} /></td>
            <td><CatastoOperationMessage value={request.current_operation} /></td>
            <td className="text-xs text-gray-500"><CatastoOperationMessage value={request.error_message} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function BatchManagementPanel({
  batch,
  startBusy,
  handleStartBatch,
  downloadBusy,
  handleDownloadBatch,
  retryBusy,
  handleRetryFailedBatch,
  cancelBusy,
  handleCancelBatch,
}: {
  batch: ElaborazioneBatchDetail;
  startBusy: boolean;
  handleStartBatch: () => Promise<void>;
  downloadBusy: boolean;
  handleDownloadBatch: () => Promise<void>;
  retryBusy: boolean;
  handleRetryFailedBatch: () => Promise<void>;
  cancelBusy: boolean;
  handleCancelBatch: () => Promise<void>;
}) {
  const canCancelBatch = !["completed", "cancelled"].includes(batch.status);
  const canRetryFailedBatch = batch.failed_items > 0 && batch.status !== "processing";
  const canStartBatch = ["pending", "failed", "cancelled"].includes(batch.status);

  return (
    <article className="overflow-hidden rounded-[28px] border border-[#d9dfd6] bg-white p-0 shadow-panel">
      <CatastoPanelHeader
        badge={
          <>
            <RefreshIcon className="h-3.5 w-3.5" />
            Gestione batch
          </>
        }
        title={batch.name ?? batch.id}
        description={`Creato ${formatDateTime(batch.created_at)} · Avvio ${formatDateTime(batch.started_at)} · Chiusura ${formatDateTime(batch.completed_at)}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <BatchActionButton
              busy={startBusy}
              busyLabel="Avvio..."
              disabled={startBusy || !canStartBatch}
              label="Avvia batch"
              onClick={() => void handleStartBatch()}
            />
            <BatchActionButton
              busy={downloadBusy}
              busyLabel="Preparazione ZIP..."
              disabled={downloadBusy || batch.completed_items === 0}
              label="Scarica tutti i PDF (ZIP)"
              onClick={() => void handleDownloadBatch()}
            />
            <BatchActionButton
              busy={retryBusy}
              busyLabel="Retry..."
              disabled={retryBusy || !canRetryFailedBatch}
              label="Riprova richieste fallite"
              onClick={() => void handleRetryFailedBatch()}
            />
            <BatchActionButton
              busy={cancelBusy}
              busyLabel="Annullamento..."
              disabled={cancelBusy || !canCancelBatch}
              label="Annulla batch"
              onClick={() => void handleCancelBatch()}
            />
          </div>
        }
      />
      <div className="overflow-x-auto">
        <BatchRequestsTable batch={batch} />
      </div>
    </article>
  );
}
