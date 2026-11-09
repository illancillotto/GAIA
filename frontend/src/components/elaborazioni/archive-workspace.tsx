"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";

import { ProtectedPage } from "@/components/app/protected-page";
import { ElaborazioneArchiveViewOption } from "@/components/elaborazioni/archive-view-option";
import {
  ArchiveBatchesPanel,
  ArchiveDocumentFilters,
  ArchiveHero,
  ArchiveWorkspaceModals,
  EMPTY_FILTERS,
  type ArchiveView,
  type FilterState,
} from "@/components/elaborazioni/archive-workspace-sections";
import { createBatchActions, createDocumentActions, triggerDownload } from "@/components/elaborazioni/archive-workspace-actions";
import {
  useArtifactPreviewSync,
  useBatchDetailsLoader,
  useComuniLoader,
  useDocumentSelection,
} from "@/components/elaborazioni/archive-workspace-hooks";
import { ElaborazionePanelHeader } from "@/components/elaborazioni/module-chrome";
import { DataTable } from "@/components/table/data-table";
import { DocumentIcon, RefreshIcon } from "@/components/ui/icons";
import {
  downloadCatastoDocumentBlob,
  getElaborazioneBatches,
  searchCatastoDocuments,
} from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr, formatDateTime } from "@/lib/presentation";
import type { CatastoComune, CatastoDocument, ElaborazioneBatch, ElaborazioneBatchDetail } from "@/types/api";

function toStartOfDay(value: string): string | undefined {
  return value ? `${value}T00:00:00` : undefined;
}

function toEndOfDay(value: string): string | undefined {
  return value ? `${value}T23:59:59` : undefined;
}

export function ElaborazioneArchiveWorkspace({ initialView }: { initialView: ArchiveView }) {
  return <ElaborazioneArchiveWorkspaceContent initialView={initialView} embedded={false} />;
}

export function ElaborazioneArchiveWorkspaceContent({
  initialView,
  embedded = false,
  isolatedView = false,
}: {
  initialView: ArchiveView;
  embedded?: boolean;
  isolatedView?: boolean;
}) {
  const activeView = initialView;
  const [modalState, setModalState] = useState<{ href: string; title: string; description?: string | null } | null>(null);
  const [batches, setBatches] = useState<ElaborazioneBatch[]>([]);
  const [batchDetails, setBatchDetails] = useState<Record<string, ElaborazioneBatchDetail>>({});
  const [batchError, setBatchError] = useState<string | null>(null);
  const [cancelBusyId, setCancelBusyId] = useState<string | null>(null);
  const [retryBusyId, setRetryBusyId] = useState<string | null>(null);
  const [artifactBusyRequestId, setArtifactBusyRequestId] = useState<string | null>(null);
  const [artifactPreviewUrls, setArtifactPreviewUrls] = useState<Record<string, string>>({});
  const [artifactPreviewMimeTypes, setArtifactPreviewMimeTypes] = useState<Record<string, string>>({});
  const [artifactPreviewLoadingIds, setArtifactPreviewLoadingIds] = useState<Record<string, boolean>>({});
  const [artifactPreviewFailedIds, setArtifactPreviewFailedIds] = useState<Record<string, boolean>>({});
  const [previewModalRequest, setPreviewModalRequest] = useState<{ requestId: string; label: string; reference: string } | null>(null);
  const artifactPreviewUrlsRef = useRef<Record<string, string>>({});

  const [documents, setDocuments] = useState<CatastoDocument[]>([]);
  const [comuni, setComuni] = useState<CatastoComune[]>([]);
  const [filters, setFilters] = useState<FilterState>(EMPTY_FILTERS);
  const [documentsError, setDocumentsError] = useState<string | null>(null);
  const [documentsBusy, setDocumentsBusy] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [selectedDocumentIds, setSelectedDocumentIds] = useState<string[]>([]);
  const [zipBusy, setZipBusy] = useState(false);

  function openWorkspaceModal(href: string, title: string, description?: string): void {
    setModalState({ href, title, description });
  }

  function openDocumentsArchive(): void {
    openWorkspaceModal(
      "/catasto/archive?view=documents",
      "Archivio documenti",
      "Vista documentale aperta in modale per mantenere il contesto dell'archivio elaborazioni.",
    );
  }

  function openBatchesArchive(): void {
    openWorkspaceModal(
      "/elaborazioni/batches",
      "Archivio batch",
      "Vista batch aperta in modale per evitare navigazioni fuori dal workspace corrente.",
    );
  }

  useEffect(() => {
    void refreshBatches();
    void loadDocuments(EMPTY_FILTERS);
  }, []);

  useEffect(() => {
    artifactPreviewUrlsRef.current = artifactPreviewUrls;
  }, [artifactPreviewUrls]);

  useEffect(() => {
    return () => {
      Object.values(artifactPreviewUrlsRef.current).forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  useComuniLoader(setComuni);
  useBatchDetailsLoader({
    batchDetails,
    batches,
    setBatchDetails,
  });
  useArtifactPreviewSync({
    artifactPreviewFailedIds,
    artifactPreviewLoadingIds,
    artifactPreviewUrls,
    batchDetails,
    setArtifactPreviewFailedIds,
    setArtifactPreviewLoadingIds,
    setArtifactPreviewMimeTypes,
    setArtifactPreviewUrls,
  });

  async function refreshBatches(): Promise<void> {
    const token = getStoredAccessToken();
    if (!token) return;

    try {
      const result = await getElaborazioneBatches(token);
      setBatches(result);
      setBatchDetails((current) => {
        const next: Record<string, ElaborazioneBatchDetail> = {};
        result.forEach((batch) => {
          if (current[batch.id]) {
            next[batch.id] = current[batch.id];
          }
        });
        return next;
      });
      setBatchError(null);
    } catch (loadError) {
      setBatchError(errorMessageOr(loadError, "Errore caricamento batch"));
    }
  }

  async function loadDocuments(nextFilters: FilterState): Promise<void> {
    const token = getStoredAccessToken();
    if (!token) return;

    setDocumentsBusy(true);
    try {
      const result = await searchCatastoDocuments(token, {
        q: nextFilters.q,
        comune: nextFilters.comune,
        foglio: nextFilters.foglio,
        particella: nextFilters.particella,
        created_from: toStartOfDay(nextFilters.createdFrom),
        created_to: toEndOfDay(nextFilters.createdTo),
      });
      setDocuments(result);
      setSelectedDocumentIds([]);
      setDocumentsError(null);
    } catch (loadError) {
      setDocumentsError(errorMessageOr(loadError, "Errore caricamento archivio documenti"));
    } finally {
      setDocumentsBusy(false);
    }
  }

  async function handleDownload(documentItem: CatastoDocument): Promise<void> {
    const token = getStoredAccessToken();
    if (!token) return;

    setDownloadingId(documentItem.id);
    try {
      const blob = await downloadCatastoDocumentBlob(token, documentItem.id);
      triggerDownload(blob, documentItem.filename);
      setDocumentsError(null);
    } catch (downloadError) {
      setDocumentsError(errorMessageOr(downloadError, "Errore download PDF"));
    } finally {
      setDownloadingId(null);
    }
  }

  const {
    toggleDocumentSelection,
    toggleAllDocumentsSelection,
  } = useDocumentSelection(documents, setSelectedDocumentIds);


  const documentColumns = useMemo<ColumnDef<CatastoDocument>[]>(
    () => [
      {
        id: "select",
        header: () => (
          <input
            aria-label="Seleziona tutti i documenti"
            checked={documents.length > 0 && selectedDocumentIds.length === documents.length}
            onChange={() => toggleAllDocumentsSelection()}
            type="checkbox"
          />
        ),
        cell: ({ row }) => (
          <input
            aria-label={`Seleziona documento ${row.original.filename}`}
            checked={selectedDocumentIds.includes(row.original.id)}
            onChange={() => toggleDocumentSelection(row.original.id)}
            type="checkbox"
          />
        ),
      },
      {
        header: "Comune",
        accessorKey: "comune",
        cell: ({ row }) => (
          <div>
            <p className="text-sm font-medium text-[#1D4E35]">{row.original.comune}</p>
            <p className="text-xs text-gray-400">{row.original.catasto}</p>
          </div>
        ),
      },
      {
        header: "Riferimento",
        accessorKey: "particella",
        cell: ({ row }) => (
          <div className="text-sm text-gray-700">
            Fg.{row.original.foglio} Part.{row.original.particella}
            {row.original.subalterno ? ` Sub.${row.original.subalterno}` : ""}
          </div>
        ),
      },
      {
        header: "Tipo visura",
        accessorKey: "tipo_visura",
        cell: ({ row }) => <span className="text-sm text-gray-700">{row.original.tipo_visura}</span>,
      },
      {
        header: "Creato",
        accessorKey: "created_at",
        cell: ({ row }) => <span className="text-sm text-gray-700">{formatDateTime(row.original.created_at)}</span>,
      },
      {
        header: "Documento",
        accessorKey: "filename",
        cell: ({ row }) => (
          <div className="flex items-center gap-3">
            <button
              className="text-sm font-medium text-[#1D4E35] transition hover:text-[#143726]"
              onClick={() =>
                openWorkspaceModal(
                  `/catasto/documents/${row.original.id}`,
                  row.original.filename,
                  "Viewer documento aperto in modale per non interrompere la consultazione dell'archivio.",
                )
              }
              type="button"
            >
              Apri viewer
            </button>
            <button
              className="text-sm text-gray-500 transition hover:text-gray-800"
              disabled={downloadingId === row.original.id}
              onClick={() => void handleDownload(row.original)}
              type="button"
            >
              {downloadingId === row.original.id ? "Download..." : "Scarica"}
            </button>
          </div>
        ),
      },
    ],
    [documents, downloadingId, selectedDocumentIds, toggleAllDocumentsSelection, toggleDocumentSelection],
  );

  const batchActions = createBatchActions({
    artifactPreviewUrls,
    refreshBatches,
    setArtifactBusyRequestId,
    setArtifactPreviewFailedIds,
    setArtifactPreviewLoadingIds,
    setArtifactPreviewMimeTypes,
    setArtifactPreviewUrls,
    setBatchError,
    setCancelBusyId,
    setPreviewModalRequest,
    setRetryBusyId,
  });
  const documentActions = createDocumentActions({
    selectedDocumentIds,
    setDocumentsError,
    setZipBusy,
  });

  const content = (
    <>
      <ArchiveHero
        activeView={activeView}
        batchError={batchError}
        batches={batches}
        documents={documents}
        documentsError={documentsError}
        embedded={embedded}
        isolatedView={isolatedView}
        selectedDocumentIds={selectedDocumentIds}
      />

      {!isolatedView ? (
        <article className="overflow-hidden rounded-[28px] border border-[#d9dfd6] bg-white shadow-panel">
          <ElaborazionePanelHeader
            badge={
              <>
                <RefreshIcon className="h-3.5 w-3.5" />
                Vista archivio
              </>
            }
            title="Scegli la vista di consultazione"
            description="Batch per la parte operativa. Documenti per l'output PDF e la ricerca archivistica."
          />
          <div className="grid gap-4 p-6 md:grid-cols-2">
            <ElaborazioneArchiveViewOption
              active={activeView === "documents"}
              description="Ricerca PDF, selezione multipla, ZIP e viewer inline."
              icon={DocumentIcon}
              onOpen={openDocumentsArchive}
              title="Documenti"
            />
            <ElaborazioneArchiveViewOption
              active={activeView === "batches"}
              description="Monitoraggio lotti, retry, annullamento e accesso al dettaglio."
              icon={RefreshIcon}
              onOpen={openBatchesArchive}
              title="Batch"
            />
          </div>
        </article>
      ) : null}

      {activeView === "batches" ? (
        <ArchiveBatchesPanel
          artifactBusyRequestId={artifactBusyRequestId}
          artifactPreviewLoadingIds={artifactPreviewLoadingIds}
          artifactPreviewUrls={artifactPreviewUrls}
          batchDetails={batchDetails}
          batches={batches}
          cancelBusyId={cancelBusyId}
          downloadingId={downloadingId}
          handleCancelBatch={batchActions.handleCancelBatch}
          handleDownload={handleDownload}
          handleDownloadRequestArtifacts={batchActions.handleDownloadRequestArtifacts}
          handleOpenPreviewModal={batchActions.handleOpenPreviewModal}
          handleRetryFailedBatch={batchActions.handleRetryFailedBatch}
          openWorkspaceModal={openWorkspaceModal}
          retryBusyId={retryBusyId}
        />
      ) : (
        <>
          <ArchiveDocumentFilters
            comuni={comuni}
            documentsBusy={documentsBusy}
            filters={filters}
            handleDownloadSelected={documentActions.handleDownloadSelected}
            loadDocuments={loadDocuments}
            selectedDocumentIds={selectedDocumentIds}
            setFilters={setFilters}
            zipBusy={zipBusy}
          />

          <article className="overflow-hidden rounded-[28px] border border-[#d9dfd6] bg-white p-0 shadow-panel">
            <ElaborazionePanelHeader
              badge={
                <>
                  <DocumentIcon className="h-3.5 w-3.5" />
                  Archivio documenti
                </>
              }
              title="Tabella documentale con apertura viewer e download inline"
              description="Le selezioni vengono azzerate a ogni nuova ricerca per evitare ZIP incoerenti."
            />
            <div className="p-5">
              <DataTable
                columns={documentColumns}
                data={documents}
                emptyTitle="Nessun documento trovato"
                emptyDescription="Non ci sono visure che corrispondono ai filtri correnti."
                initialPageSize={12}
              />
            </div>
          </article>
        </>
      )}
      <ArchiveWorkspaceModals
        artifactPreviewMimeTypes={artifactPreviewMimeTypes}
        artifactPreviewUrls={artifactPreviewUrls}
        modalState={modalState}
        previewModalRequest={previewModalRequest}
        setModalState={setModalState}
        setPreviewModalRequest={setPreviewModalRequest}
      />
    </>
  );

  if (embedded) {
    return <div className="space-y-6">{content}</div>;
  }

  return (
    <ProtectedPage
      title="Elaborazioni"
      description="Monitoraggio dei batch e accesso ai documenti prodotti dal runtime."
      breadcrumb="Elaborazioni / Batch"
    >
      {content}
    </ProtectedPage>
  );
}
