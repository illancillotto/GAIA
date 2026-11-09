"use client";

import type { ReactNode } from "react";

import { RefreshIcon } from "@/components/ui/icons";

import { CatastoFilePicker } from "../file-picker";
import {
  BULK_TEMPLATE_GROUPS,
  downloadTemplateCsv,
  downloadTemplateExcel,
  formatJobStatus,
  formatOperationKind,
  jobStatusToneClass,
} from "./anagraficaBulkPanelModel";
import type { BulkOperationHistoryItem, ExportFormat } from "./anagraficaBulkPanelModel";
import type { BulkPanelActions } from "./anagraficaBulkPanelActions";
import type { BulkPanelState, BulkPanelView } from "./useAnagraficaBulkPanel";

function BulkDialogShell({ maxWidthClass, children }: { maxWidthClass: string; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div className={`w-full ${maxWidthClass} rounded-2xl bg-white p-6 shadow-xl`}>
        {children}
      </div>
    </div>
  );
}

type BulkConfirmDialogsProps = Pick<BulkPanelState, "exportChoice" | "setExportChoice" | "showDeleteHistoryConfirm" | "setShowDeleteHistoryConfirm"> &
  Pick<BulkPanelActions, "exportComune" | "deleteOperationHistory"> &
  Pick<BulkPanelView, "busy">;

export function BulkConfirmDialogs({
  exportChoice,
  setExportChoice,
  showDeleteHistoryConfirm,
  setShowDeleteHistoryConfirm,
  exportComune,
  deleteOperationHistory,
  busy,
}: BulkConfirmDialogsProps) {
  return (
    <>
      {exportChoice ? (
        <BulkDialogShell maxWidthClass="max-w-md">
          <p className="text-lg font-semibold text-gray-900">Scegli la fonte dei dati</p>
          <p className="mt-2 text-sm text-gray-600">Per il comune selezionato puoi usare il dato già presente in GAIA oppure interrogare Capacitas live.</p>
          <div className="mt-5 grid gap-2">
            <button type="button" className="btn-primary" disabled={busy} onClick={() => void exportComune(exportChoice, "gaia")}>Esporta con dato GAIA</button>
            <button type="button" className="btn-secondary" disabled={busy} onClick={() => void exportComune(exportChoice, "live")}>Esporta live</button>
            <button type="button" className="btn-secondary" disabled={busy} onClick={() => setExportChoice(null)}>Annulla</button>
          </div>
        </BulkDialogShell>
      ) : null}

      {showDeleteHistoryConfirm ? (
        <BulkDialogShell maxWidthClass="max-w-md">
          <p className="text-lg font-semibold text-gray-900">Cancellare lo storico?</p>
          <p className="mt-2 text-sm text-gray-600">
            Verranno eliminati definitivamente tutti i job di elaborazione massiva salvati per il tuo utente. Dopo il refresh della pagina non saranno più visibili.
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className="btn-secondary" disabled={busy} onClick={() => setShowDeleteHistoryConfirm(false)}>
              Annulla
            </button>
            <button type="button" className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60" disabled={busy} onClick={() => void deleteOperationHistory()}>
              {busy ? "Cancellazione..." : "Cancella storico"}
            </button>
          </div>
        </BulkDialogShell>
      ) : null}
    </>
  );
}

type BulkProgressDialogProps = Pick<BulkPanelState, "bulkProgress" | "setBulkProgress">;

export function BulkProgressDialog({ bulkProgress, setBulkProgress }: BulkProgressDialogProps) {
  const progressPercent =
    bulkProgress.total > 0 ? Math.round((bulkProgress.processed / bulkProgress.total) * 100) : 0;
  const canCloseProgress = bulkProgress.phase === "completed" || bulkProgress.phase === "error";

  if (!bulkProgress.open) return null;

  return (
    <BulkDialogShell maxWidthClass="max-w-lg">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-lg font-semibold text-gray-900">
            {bulkProgress.phase === "completed" ? "Elaborazione completata" : bulkProgress.phase === "error" ? "Elaborazione interrotta" : "Elaborazione in corso"}
          </p>
          <p className="mt-1 text-sm text-gray-600">
            {bulkProgress.phase === "completed"
              ? "Elaborazione completata."
              : bulkProgress.phase === "error"
                ? "L'elaborazione si e interrotta."
                : "Sto processando le righe del file a blocchi."}
          </p>
        </div>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-semibold text-slate-700">
          {progressPercent}%
        </span>
      </div>

      <div className="mt-5">
        <div className="mb-2 flex items-center justify-between text-sm text-gray-600">
          <span>
            {bulkProgress.processed} di {bulkProgress.total} righe
          </span>
          <span>{bulkProgress.phase === "completed" ? "Completato" : "Elaborazione"}</span>
        </div>
        <div className="h-3 overflow-hidden rounded-full bg-slate-100">
          <div
            className={[
              "h-full rounded-full transition-all duration-300",
              bulkProgress.phase === "error" ? "bg-red-500" : bulkProgress.phase === "completed" ? "bg-emerald-500" : "bg-blue-600",
            ].join(" ")}
            style={{ width: `${Math.max(progressPercent, bulkProgress.phase === "processing" ? 4 : 0)}%` }}
          />
        </div>
        <p className="mt-3 text-sm text-gray-700">
          Riga corrente: <span className="font-medium">{bulkProgress.currentLabel || "Preparazione..."}</span>
        </p>
      </div>

      {canCloseProgress ? (
        <div className="mt-5 flex justify-end">
          <button type="button" className="btn-primary" onClick={() => setBulkProgress((prev) => ({ ...prev, open: false }))}>
            Chiudi
          </button>
        </div>
      ) : null}
    </BulkDialogShell>
  );
}

function BulkTemplateDownloads({ busy }: { busy: boolean }) {
  return (
    <div className="mt-4 grid gap-4 md:grid-cols-2">
      {BULK_TEMPLATE_GROUPS.map((group) => (
        <div key={group.filenameStem} className="space-y-2">
          <span className="label-caption">{group.label}</span>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-secondary" disabled={busy} onClick={() => downloadTemplateCsv(group.rows, group.filenameStem)}>
              Template CSV
            </button>
            <button type="button" className="btn-secondary" disabled={busy} onClick={() => downloadTemplateExcel(group.rows, group.filenameStem)}>
              Template Excel
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

type BulkUploadSectionProps = Pick<BulkPanelState, "isProcessing" | "sourceFile" | "setSourceFile" | "inferredKind" | "isFileValidated"> &
  Pick<BulkPanelActions, "resetSourceSelection" | "validateSelectedFile" | "runBulkSearch"> &
  Pick<BulkPanelView, "busy">;

export function BulkUploadSection({
  isProcessing,
  sourceFile,
  setSourceFile,
  inferredKind,
  isFileValidated,
  resetSourceSelection,
  validateSelectedFile,
  runBulkSearch,
  busy,
}: BulkUploadSectionProps) {
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-gray-900">Template ed upload</p>
          <p className="mt-1 text-sm text-gray-500">
            Seleziona un template, scarica l’esempio e carica un file <span className="font-medium">.xlsx</span> o{" "}
            <span className="font-medium">.csv</span> con le colonne richieste.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn-secondary"
            disabled={isProcessing || !sourceFile}
            onClick={resetSourceSelection}
          >
            Reset
          </button>
        </div>
      </div>

      <BulkTemplateDownloads busy={busy} />

      <div className="mt-4 rounded-xl border border-dashed border-gray-200 bg-gray-50/70 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <CatastoFilePicker
            id="catasto-bulk-file"
            label="File ricerca anagrafica"
            accept=".xlsx,.csv"
            file={sourceFile}
            disabled={isProcessing}
            onChange={(file) => {
              if (!file) return;
              setSourceFile(file);
              void validateSelectedFile(file);
            }}
            hint="Carica un file .xlsx o .csv dopo aver scaricato il template corretto."
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-gray-900">
              {sourceFile ? sourceFile.name : "Nessun file selezionato"}
            </p>
            <p className="mt-1 text-xs text-gray-500">
              {sourceFile ? (
                <>
                  Intestazioni verificate lato browser
                  {inferredKind ? ` · ${inferredKind === "CF_PIVA_PARTICELLE" ? "CF/P.IVA → Particelle" : "Particelle → Intestatari"}` : ""}
                  {isFileValidated ? " · pronto per upload backend" : ""}
                </>
              ) : (
                "Seleziona il file per validare le colonne; il parsing righe avverrà sul backend."
              )}
            </p>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-dashed border-gray-200 pt-4">
          <p className="text-xs text-gray-500">
            Questa azione elabora il file caricato sopra e popola la preview con le righe trovate.
          </p>
          <button className="btn-primary" type="button" disabled={isProcessing || !sourceFile || !isFileValidated} onClick={() => void runBulkSearch(sourceFile!)}>
            <RefreshIcon className="h-4 w-4" />
            {isProcessing ? "Elaborazione file…" : "Elabora righe file"}
          </button>
        </div>
      </div>
    </>
  );
}

function BulkHistoryButton({
  isProcessing,
  isExporting,
  onClick,
  children,
}: Pick<BulkPanelState, "isProcessing" | "isExporting"> & { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      className="btn-secondary"
      disabled={isProcessing || isExporting}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function BulkReexportButton({
  item,
  format,
  formatLabel,
  isProcessing,
  isExporting,
  reexportJob,
}: Pick<BulkPanelState, "isProcessing" | "isExporting"> &
  Pick<BulkPanelActions, "reexportJob"> & {
    item: BulkOperationHistoryItem;
    format: ExportFormat;
    formatLabel: string;
  }) {
  return (
    <BulkHistoryButton isProcessing={isProcessing} isExporting={isExporting} onClick={() => void reexportJob(item, format)}>
      {isExporting ? `Export ${formatLabel}...` : `Riesporta ${formatLabel}`}
    </BulkHistoryButton>
  );
}

type BulkHistoryCardProps = Pick<BulkPanelState, "operationHistory" | "isProcessing" | "isExporting" | "setShowDeleteHistoryConfirm"> &
  Pick<BulkPanelActions, "reloadJobResults" | "reexportJob">;

export function BulkHistoryCard({
  operationHistory,
  isProcessing,
  isExporting,
  setShowDeleteHistoryConfirm,
  reloadJobResults,
  reexportJob,
}: BulkHistoryCardProps) {
  return (
    <article className="panel-card">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-gray-900">Ultime operazioni</p>
          <p className="mt-1 text-sm text-gray-500">Ultimi 5 job persistiti per il tuo utente, con stato e risultati ricaricabili.</p>
        </div>
        {operationHistory.length > 0 ? (
          <button
            type="button"
            className="btn-secondary"
            disabled={isProcessing}
            onClick={() => setShowDeleteHistoryConfirm(true)}
          >
            Cancella storico
          </button>
        ) : null}
      </div>
      {operationHistory.length === 0 ? (
        <p className="mt-4 text-sm text-gray-500">Nessuna operazione salvata.</p>
      ) : (
        <div className="mt-4 space-y-2">
          {operationHistory.map((item) => (
            <div key={item.id} className="rounded-xl border border-gray-100 bg-gray-50 p-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-gray-900">{item.source_filename ?? "Elaborazione senza file"}</p>
                  <p className="mt-1 text-xs text-gray-500">
                    {new Intl.DateTimeFormat("it-IT", {
                      dateStyle: "short",
                      timeStyle: "short",
                    }).format(new Date(item.created_at))}{" "}
                    · {formatOperationKind(item.kind)}
                    {item.skipped_rows ? ` · ${item.skipped_rows} righe vuote saltate` : ""}
                  </p>
                  {item.current_label ? <p className="mt-1 text-xs text-gray-500">{item.current_label}</p> : null}
                </div>
                <div className="flex flex-wrap gap-2 text-xs text-gray-700">
                  <span
                    className={[
                      "rounded-full px-2.5 py-1",
                      jobStatusToneClass(item.status),
                    ].join(" ")}
                  >
                    {formatJobStatus(item.status)}
                  </span>
                  <span className="rounded-full bg-white px-2.5 py-1">Totale: {item.summary.total}</span>
                  <span className="rounded-full bg-white px-2.5 py-1">Progresso: {item.processed_rows}/{item.total_rows}</span>
                  <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-700">FOUND: {item.summary.found}</span>
                  <span className="rounded-full bg-white px-2.5 py-1">NOT_FOUND: {item.summary.notFound}</span>
                  <span className="rounded-full bg-amber-50 px-2.5 py-1 text-amber-700">MULTIPLE: {item.summary.multiple}</span>
                  <span className="rounded-full bg-red-50 px-2.5 py-1 text-red-700">ERROR: {item.summary.error}</span>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <BulkHistoryButton isProcessing={isProcessing} isExporting={isExporting} onClick={() => reloadJobResults(item)}>
                  Ricarica risultati
                </BulkHistoryButton>
                <BulkReexportButton item={item} format="csv" formatLabel="CSV" isProcessing={isProcessing} isExporting={isExporting} reexportJob={reexportJob} />
                <BulkReexportButton item={item} format="xlsx" formatLabel="Excel" isProcessing={isProcessing} isExporting={isExporting} reexportJob={reexportJob} />
              </div>
            </div>
          ))}
        </div>
      )}
    </article>
  );
}
