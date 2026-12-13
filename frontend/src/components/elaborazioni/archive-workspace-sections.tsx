import type { Dispatch, SetStateAction } from "react";

import { ElaborazioneHero, ElaborazioneMiniStat, ElaborazioneNoticeCard, ElaborazionePanelHeader } from "@/components/elaborazioni/module-chrome";
import { ElaborazioneStatusBadge } from "@/components/elaborazioni/status-badge";
import { ElaborazioneWorkspaceModal } from "@/components/elaborazioni/workspace-modal";
import { TableFilters } from "@/components/table/table-filters";
import { EmptyState } from "@/components/ui/empty-state";
import { FolderIcon, RefreshIcon, SearchIcon } from "@/components/ui/icons";
import type { PreviewModalRequest } from "@/components/elaborazioni/archive-workspace-actions";
import { formatDateTime } from "@/lib/presentation";
import type { CatastoComune, CatastoDocument, ElaborazioneBatch, ElaborazioneBatchDetail } from "@/types/api";

type Setter<T> = Dispatch<SetStateAction<T>>;

export type ArchiveView = "batches" | "documents";

export type FilterState = {
  q: string;
  comune: string;
  foglio: string;
  particella: string;
  createdFrom: string;
  createdTo: string;
};

export const EMPTY_FILTERS: FilterState = {
  q: "",
  comune: "",
  foglio: "",
  particella: "",
  createdFrom: "",
  createdTo: "",
};

function getArtifactActionClassName(disabled = false): string {
  return [
    "inline-flex items-center rounded-full border px-3 py-1.5 text-xs font-semibold transition",
    disabled
      ? "cursor-not-allowed border-gray-200 bg-gray-100 text-gray-400"
      : "border-[#cfe0d5] bg-[#f3f8f4] text-[#1D4E35] hover:border-[#1D4E35] hover:bg-[#e8f2eb]",
  ].join(" ");
}

function ArtifactActionButton({ busy, busyLabel, idleLabel, onClick }: { busy: boolean; busyLabel: string; idleLabel: string; onClick: () => void }) {
  return (
    <button
      className={getArtifactActionClassName(busy)}
      disabled={busy}
      onClick={onClick}
      type="button"
    >
      {busy ? busyLabel : idleLabel}
    </button>
  );
}

// Batch and Completati stats, shown by both hero layouts.
function ArchiveBatchStats({
  batches,
  completedCount,
  embedded,
  failedCount,
  processingCount,
}: {
  batches: ElaborazioneBatch[];
  completedCount: number;
  embedded: boolean;
  failedCount: number;
  processingCount: number;
}) {
  return (
    <>
      <ElaborazioneMiniStat compact={embedded} eyebrow="Batch" value={batches.length} description={`${processingCount} in lavorazione · ${failedCount} con errori`} />
      <ElaborazioneMiniStat compact={embedded} eyebrow="Completati" value={completedCount} description="Lotti conclusi disponibili nello storico." tone={completedCount > 0 ? "success" : "default"} />
    </>
  );
}

export function ArchiveHero({
  activeView,
  batchError,
  batches,
  documents,
  documentsError,
  embedded,
  isolatedView,
  selectedDocumentIds,
}: {
  activeView: ArchiveView;
  batchError: string | null;
  batches: ElaborazioneBatch[];
  documents: CatastoDocument[];
  documentsError: string | null;
  embedded: boolean;
  isolatedView: boolean;
  selectedDocumentIds: string[];
}) {
  const completedCount = batches.filter((batch) => batch.status === "completed").length;
  const processingCount = batches.filter((batch) => batch.status === "processing").length;
  const failedCount = batches.filter((batch) => batch.failed_items > 0 || batch.status === "failed").length;
  const sharedError = activeView === "batches" ? batchError : documentsError;
  const batchOnlyMode = isolatedView && activeView === "batches";

  return (
    <ElaborazioneHero
      compact={embedded}
      badge={
        <>
          <FolderIcon className="h-3.5 w-3.5" />
          Archivio
        </>
      }
      title={embedded ? "Archivio" : "Monitor operativo delle elaborazioni e accesso ai documenti prodotti."}
      description={
        embedded
          ? batchOnlyMode
            ? "Monitor batch, retry e dettaglio."
            : "Batch e documenti in un'unica vista."
          : batchOnlyMode
            ? "Archivio operativo dedicato ai lotti del runtime elaborazioni: monitoraggio, retry, annullamento e accesso al dettaglio."
            : "La vista batch è il punto d'accesso canonico al runtime. I documenti restano consultabili nel dominio catasto."
      }
      actions={
        sharedError ? (
          <ElaborazioneNoticeCard compact={embedded} title="Errore archivio" description={sharedError} tone="danger" />
        ) : (
          <ElaborazioneNoticeCard
            compact={embedded}
            title={batchOnlyMode ? "Archivio batch" : "Vista unificata"}
            description={
              batchOnlyMode
                ? "Questa vista e concentrata solo sui batch del runtime, senza elementi documentali."
                : "Usa Batch per monitorare lotti e retry; usa Documenti per ricerca, ZIP e apertura viewer."
            }
          />
        )
      }
    >
      {batchOnlyMode ? (
        <div className="grid gap-3 sm:grid-cols-3">
          <ArchiveBatchStats batches={batches} completedCount={completedCount} embedded={embedded} failedCount={failedCount} processingCount={processingCount} />
          <ElaborazioneMiniStat compact={embedded} eyebrow="Falliti" value={failedCount} description="Batch con richieste fallite o errori in corso." tone={failedCount > 0 ? "warning" : "default"} />
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-4">
          <ElaborazioneMiniStat compact={embedded} eyebrow="Documenti" value={documents.length} description="Risultati correnti della ricerca documentale." />
          <ElaborazioneMiniStat compact={embedded} eyebrow="Selezione ZIP" value={selectedDocumentIds.length} description="Documenti pronti per export massivo." tone={selectedDocumentIds.length > 0 ? "success" : "default"} />
          <ArchiveBatchStats batches={batches} completedCount={completedCount} embedded={embedded} failedCount={failedCount} processingCount={processingCount} />
        </div>
      )}
    </ElaborazioneHero>
  );
}

type BatchRequestActionsProps = {
  artifactBusyRequestId: string | null;
  artifactPreviewLoadingIds: Record<string, boolean>;
  artifactPreviewUrls: Record<string, string>;
  batch: ElaborazioneBatch;
  batchDetails: Record<string, ElaborazioneBatchDetail>;
  downloadingId: string | null;
  handleDownload: (documentItem: CatastoDocument) => Promise<void>;
  handleDownloadRequestArtifacts: (requestId: string) => Promise<void>;
  handleOpenPreviewModal: (request: ElaborazioneBatchDetail["requests"][number]) => Promise<void>;
};

type BatchRowProps = BatchRequestActionsProps & {
  cancelBusyId: string | null;
  handleCancelBatch: (batchId: string) => Promise<void>;
  handleRetryFailedBatch: (batchId: string) => Promise<void>;
  openWorkspaceModal: (href: string, title: string, description?: string) => void;
  retryBusyId: string | null;
};

type BatchesPanelProps = Omit<BatchRowProps, "batch"> & { batches: ElaborazioneBatch[] };

function ArchiveBatchRequestActions({
  artifactBusyRequestId,
  artifactPreviewLoadingIds,
  artifactPreviewUrls,
  batch,
  batchDetails,
  downloadingId,
  handleDownload,
  handleDownloadRequestArtifacts,
  handleOpenPreviewModal,
}: BatchRequestActionsProps) {
  const detail = batchDetails[batch.id];
  if (!detail || detail.requests.length !== 1) {
    return null;
  }
  const request = detail.requests[0];
  const downloadPdfItem: CatastoDocument = {
    id: request.document_id ?? "",
    user_id: 0,
    request_id: request.id,
    batch_id: batch.id,
    search_mode: request.search_mode,
    comune: request.comune,
    foglio: request.foglio,
    particella: request.particella,
    subalterno: request.subalterno,
    catasto: request.catasto,
    tipo_visura: request.tipo_visura,
    subject_kind: request.subject_kind,
    subject_id: request.subject_id,
    request_type: request.request_type,
    intestazione: request.intestazione,
    filename: `${batch.name ?? batch.id}.pdf`,
    file_size: null,
    codice_fiscale: null,
    created_at: batch.created_at,
  };
  return (
    <>
      {request.artifact_dir ? (
        <ArtifactActionButton
          busy={artifactBusyRequestId === request.id}
          busyLabel="Download artifact..."
          idleLabel="Scarica artifact"
          onClick={() => void handleDownloadRequestArtifacts(request.id)}
        />
      ) : null}
      {artifactPreviewLoadingIds[request.id] ? <span className="text-[11px] text-gray-400">Caricamento preview...</span> : null}
      {artifactPreviewUrls[request.id] ? (
        <button
          className={getArtifactActionClassName()}
          onClick={() => void handleOpenPreviewModal(request)}
          type="button"
        >
          {request.status === "completed" ? "Preview PDF" : "Preview screenshot"}
        </button>
      ) : null}
      {request.status === "completed" && request.document_id && !artifactPreviewUrls[request.id] ? (
        <ArtifactActionButton
          busy={artifactPreviewLoadingIds[request.id]}
          busyLabel="Caricamento PDF..."
          idleLabel="Preview PDF"
          onClick={() => void handleOpenPreviewModal(request)}
        />
      ) : null}
      {request.document_id ? (
        <ArtifactActionButton
          busy={downloadingId === request.document_id}
          busyLabel="Download PDF..."
          idleLabel="Scarica PDF"
          onClick={() => void handleDownload(downloadPdfItem)}
        />
      ) : null}
    </>
  );
}

function ArchiveBatchRow({
  batch,
  cancelBusyId,
  handleCancelBatch,
  handleRetryFailedBatch,
  openWorkspaceModal,
  retryBusyId,
  ...requestActionProps
}: BatchRowProps) {
  return (
    <tr key={batch.id}>
      <td>{batch.name ?? batch.id}</td>
      <td><ElaborazioneStatusBadge status={batch.status} /></td>
      <td>{batch.total_items}</td>
      <td>{batch.current_operation ?? "—"}</td>
      <td>{formatDateTime(batch.created_at)}</td>
      <td>
        <div className="flex flex-wrap items-center gap-3">
          <button
            className="text-sm text-gray-500 transition hover:text-gray-800 disabled:cursor-not-allowed disabled:text-gray-300"
            disabled={retryBusyId === batch.id || batch.failed_items === 0 || batch.status === "processing"}
            onClick={() => void handleRetryFailedBatch(batch.id)}
            type="button"
          >
            {retryBusyId === batch.id ? "Retry..." : "Riprova fallite"}
          </button>
          <button
            className="text-sm text-gray-500 transition hover:text-gray-800 disabled:cursor-not-allowed disabled:text-gray-300"
            disabled={cancelBusyId === batch.id || ["completed", "cancelled"].includes(batch.status)}
            onClick={() => void handleCancelBatch(batch.id)}
            type="button"
          >
            {cancelBusyId === batch.id ? "Annullamento..." : "Annulla"}
          </button>
          <ArchiveBatchRequestActions batch={batch} {...requestActionProps} />
        </div>
      </td>
      <td>
        <button
          className="font-medium text-[#1D4E35] transition hover:text-[#143726]"
          onClick={() =>
            openWorkspaceModal(
              `/elaborazioni/batches/${batch.id}`,
              batch.name ?? batch.id,
              "Dettaglio batch aperto in modale per restare nell'archivio.",
            )
          }
          type="button"
        >
          Apri
        </button>
      </td>
    </tr>
  );
}

export function ArchiveBatchesPanel({ batches, ...rowProps }: BatchesPanelProps) {
  return (
    <article className="overflow-hidden rounded-[28px] border border-[#d9dfd6] bg-white p-0 shadow-panel">
      <ElaborazionePanelHeader
        badge={
          <>
            <RefreshIcon className="h-3.5 w-3.5" />
            Storico batch
          </>
        }
        title="Monitoraggio dei lotti creati nel modulo elaborazioni"
        description="Apri il dettaglio per vedere progress realtime, richieste riga per riga e CAPTCHA manuali."
      />
      {batches.length === 0 ? (
        <div className="p-5">
          <EmptyState icon={SearchIcon} title="Nessun batch presente" description="Apri /elaborazioni/new-batch per creare una richiesta o importare un lotto." />
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>Nome</th>
                <th>Stato</th>
                <th>Totale</th>
                <th>Operazione</th>
                <th>Creato</th>
                <th>Azioni</th>
                <th>Dettaglio</th>
              </tr>
            </thead>
            <tbody>
              {batches.map((batch) => (
                <ArchiveBatchRow batch={batch} key={batch.id} {...rowProps} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </article>
  );
}

type FilterField = "q" | "foglio" | "particella" | "createdFrom" | "createdTo";

// One labelled filter input; attribute order follows the markup it replaces.
function ArchiveFilterInput({
  field,
  filters,
  inputMode,
  label,
  placeholder,
  setFilters,
  type,
}: {
  field: FilterField;
  filters: FilterState;
  inputMode?: "numeric";
  label: string;
  placeholder?: string;
  setFilters: Setter<FilterState>;
  type?: "date";
}) {
  return (
    <label className="text-sm font-medium text-gray-700">
      {label}
      <input
        className="form-control mt-1"
        inputMode={inputMode}
        onChange={(event) => setFilters((current) => ({ ...current, [field]: event.target.value }))}
        placeholder={placeholder}
        type={type}
        value={filters[field]}
      />
    </label>
  );
}

type DocumentFiltersProps = {
  comuni: CatastoComune[];
  documentsBusy: boolean;
  filters: FilterState;
  handleDownloadSelected: () => Promise<void>;
  loadDocuments: (nextFilters: FilterState) => Promise<void>;
  selectedDocumentIds: string[];
  setFilters: Setter<FilterState>;
  zipBusy: boolean;
};

export function ArchiveDocumentFilters({
  comuni,
  documentsBusy,
  filters,
  handleDownloadSelected,
  loadDocuments,
  selectedDocumentIds,
  setFilters,
  zipBusy,
}: DocumentFiltersProps) {
  return (
    <article className="overflow-hidden rounded-[28px] border border-[#d9dfd6] bg-white shadow-panel">
      <ElaborazionePanelHeader
        badge={
          <>
            <SearchIcon className="h-3.5 w-3.5" />
            Filtri documenti
          </>
        }
        title="Ricerca per comune, riferimento e periodo"
        description="Combina filtri testuali e temporali per restringere il dataset prima del download o dell'apertura del viewer."
      />
      <div className="p-6">
        <TableFilters>
        <ArchiveFilterInput field="q" filters={filters} label="Ricerca libera" setFilters={setFilters} placeholder="Comune, file, foglio o particella" />
          <label className="text-sm font-medium text-gray-700">
            Comune
            <select
              className="form-control mt-1"
              onChange={(event) => setFilters((current) => ({ ...current, comune: event.target.value }))}
              value={filters.comune}
            >
              <option value="">Tutti i comuni</option>
              {comuni.map((comune) => (
                <option key={comune.id} value={comune.nome}>
                  {comune.nome}
                </option>
              ))}
            </select>
          </label>
        <ArchiveFilterInput field="foglio" filters={filters} label="Foglio" setFilters={setFilters} inputMode="numeric" placeholder="Es. 5" />
        <ArchiveFilterInput field="particella" filters={filters} label="Particella" setFilters={setFilters} inputMode="numeric" placeholder="Es. 120" />
        <ArchiveFilterInput field="createdFrom" filters={filters} label="Data da" setFilters={setFilters} type="date" />
        <ArchiveFilterInput field="createdTo" filters={filters} label="Data a" setFilters={setFilters} type="date" />
        </TableFilters>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button className="btn-primary" disabled={documentsBusy} onClick={() => void loadDocuments(filters)} type="button">
            {documentsBusy ? "Ricerca..." : "Applica filtri"}
          </button>
          <button
            className="btn-secondary"
            disabled={documentsBusy}
            onClick={() => {
              setFilters(EMPTY_FILTERS);
              void loadDocuments(EMPTY_FILTERS);
            }}
            type="button"
          >
            Reset
          </button>
          <button
            className="btn-secondary"
            disabled={zipBusy || selectedDocumentIds.length === 0}
            onClick={() => void handleDownloadSelected()}
            type="button"
          >
            {zipBusy ? "Preparazione ZIP..." : `Scarica selezione (${selectedDocumentIds.length})`}
          </button>
        </div>
      </div>
    </article>
  );
}

export function ArchiveWorkspaceModals({
  artifactPreviewMimeTypes,
  artifactPreviewUrls,
  modalState,
  previewModalRequest,
  setModalState,
  setPreviewModalRequest,
}: {
  artifactPreviewMimeTypes: Record<string, string>;
  artifactPreviewUrls: Record<string, string>;
  modalState: { href: string; title: string; description?: string | null } | null;
  previewModalRequest: PreviewModalRequest | null;
  setModalState: Setter<{ href: string; title: string; description?: string | null } | null>;
  setPreviewModalRequest: Setter<PreviewModalRequest | null>;
}) {
  const previewModalUrl = previewModalRequest ? artifactPreviewUrls[previewModalRequest.requestId] ?? null : null;
  const previewModalMimeType = previewModalRequest ? artifactPreviewMimeTypes[previewModalRequest.requestId] ?? null : null;

  return (
    <>
      <ElaborazioneWorkspaceModal
        description={modalState?.description}
        href={modalState?.href ?? null}
        onClose={() => setModalState(null)}
        open={modalState != null}
        title={modalState?.title ?? "Workspace"}
      />
      {previewModalRequest && previewModalUrl ? (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/45 px-4 py-6 backdrop-blur-sm">
          <div className="flex max-h-[96vh] w-full max-w-[96vw] flex-col overflow-hidden rounded-[28px] border border-gray-200 bg-white shadow-[0_30px_90px_rgba(15,23,42,0.24)]">
            <div className="flex items-center justify-between gap-4 border-b border-gray-100 px-6 py-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#1D4E35]">
                  {previewModalMimeType === "application/pdf" ? "Preview PDF" : "Preview screen"}
                </p>
                <h2 className="mt-1 text-lg font-semibold text-gray-900">{previewModalRequest.label}</h2>
                <p className="mt-1 text-sm text-gray-500">{previewModalRequest.reference}</p>
              </div>
              <button className="btn-secondary" onClick={() => setPreviewModalRequest(null)} type="button">
                Chiudi
              </button>
            </div>
            <div className="overflow-auto bg-[#f4f7f5] p-5">
              <div className="overflow-hidden rounded-2xl border border-[#d9dfd6] bg-white p-3">
                {previewModalMimeType === "application/pdf" ? (
                  <iframe
                    className="h-[84vh] w-full rounded-xl border border-[#d9dfd6] bg-white"
                    src={previewModalUrl}
                    title={`PDF visura richiesta ${previewModalRequest.requestId}`}
                  />
                ) : (
                  <>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      alt={`Preview artifact richiesta ${previewModalRequest.requestId}`}
                      className="h-auto w-full rounded-xl border border-[#d9dfd6] object-contain"
                      src={previewModalUrl}
                    />
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
