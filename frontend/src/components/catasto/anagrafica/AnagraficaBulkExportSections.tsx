"use client";

import { DocumentIcon } from "@/components/ui/icons";

import { describeExportJob, jobStatusToneClass } from "./anagraficaBulkPanelModel";
import type { ExportFormat, ExportScopeKind } from "./anagraficaBulkPanelModel";
import type { BulkPanelActions } from "./anagraficaBulkPanelActions";
import { MultiSelectChecklist } from "./MultiSelectChecklist";
import type { MultiSelectOption } from "./MultiSelectChecklist";
import type { BulkPanelState, BulkPanelView } from "./useAnagraficaBulkPanel";

const EXPORT_SCOPE_CONTENT = {
  distretti: {
    title: "Export intestatari per distretto",
    description: "Scarica le particelle correnti di uno o più distretti con intestatari, dati Capacitas, distretto e campi riordino. Con più distretti ottieni un unico file.",
    runningLabel: "Export distretto in corso",
    instruction: "Seleziona uno o più distretti e scegli il formato da scaricare.",
    label: "Distretti",
    emptyMessage: "Nessun distretto disponibile.",
    suffix: "distretti",
    className: "mt-4 rounded-xl border border-blue-100 bg-blue-50/50 p-4",
  },
  comuni: {
    title: "Export intestatari per comune",
    description: "Esporta le particelle correnti di uno o più comuni in un unico file. Con un solo comune puoi scegliere tra dato GAIA e dato live Capacitas; con più comuni viene usato il dato GAIA. Il file include anche l’indicazione e il dettaglio dei dati SISTER quando disponibili.",
    runningLabel: "Export comuni in corso",
    instruction: "Seleziona uno o più comuni e scegli il formato da scaricare.",
    label: "Comuni",
    emptyMessage: "Nessun comune disponibile.",
    suffix: "comuni",
    className: "mt-4 rounded-xl border border-emerald-100 bg-emerald-50/50 p-4",
  },
} as const;

function ExportSpinner() {
  return (
    <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle className="opacity-25" cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="3" />
      <path className="opacity-90" fill="currentColor" d="M21 12a9 9 0 0 0-9-9v3a6 6 0 0 1 6 6h3Z" />
    </svg>
  );
}

function ExportScopeSection({
  kind,
  options,
  selected,
  onChange,
  onExport,
  busy,
  exportingScope,
  isJobRunning,
}: {
  kind: ExportScopeKind;
  options: MultiSelectOption[];
  selected: string[];
  onChange: (values: string[]) => void;
  onExport: (format: ExportFormat) => void;
  busy: boolean;
  exportingScope: { kind: ExportScopeKind; format: ExportFormat } | null;
  isJobRunning: boolean;
}) {
  const content = EXPORT_SCOPE_CONTENT[kind];
  const currentExport = exportingScope?.kind === kind ? exportingScope : null;
  const pendingJob = isJobRunning && !currentExport;

  return (
    <div className={content.className}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-gray-900">{content.title}</p>
          <p className="mt-1 text-sm text-gray-600">{content.description}</p>
        </div>
        {currentExport || isJobRunning ? (
          <div
            className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-white px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-blue-700 shadow-sm"
            role="status"
            aria-live="polite"
          >
            <ExportSpinner />
            {currentExport ? `Export ${currentExport.format === "csv" ? "CSV" : "Excel"} in corso` : content.runningLabel}
          </div>
        ) : null}
      </div>
      <p className="mt-1 text-sm text-gray-600">
        {currentExport
          ? "Sto preparando il file sul backend. Il download partirà automaticamente appena pronto."
          : pendingJob
            ? "Sto preparando il file sul backend. Quando sarà pronto resterà disponibile negli ultimi export."
            : content.instruction}
      </p>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <MultiSelectChecklist
          label={content.label}
          options={options}
          selected={selected}
          onChange={onChange}
          disabled={busy || options.length === 0}
          emptyMessage={content.emptyMessage}
        />
        {(["csv", "xlsx"] as const).map((format) => {
          const isExporting = currentExport?.format === format;
          const formatLabel = format === "csv" ? "CSV" : "Excel";
          return (
            <button key={format} className="btn-secondary" type="button" disabled={busy || selected.length === 0} onClick={() => onExport(format)}>
              {isExporting ? (
                <ExportSpinner />
              ) : (
                <DocumentIcon className="h-4 w-4" />
              )}
              {isExporting ? `Export ${formatLabel} in corso...` : `Export ${formatLabel} ${content.suffix}`}
            </button>
          );
        })}
      </div>
    </div>
  );
}

type BulkExportControlsProps = Pick<
  BulkPanelState,
  "inferredKind" | "results" | "isExporting" | "exportingScope" | "selectedDistretti" | "setSelectedDistretti" | "selectedComuni" | "setSelectedComuni"
> &
  Pick<BulkPanelActions, "exportVeloce" | "exportScope" | "exportComuni"> &
  Pick<BulkPanelView, "busy" | "distrettiOptions" | "comuniOptions" | "isDistrettoExportRunning" | "activeScopeKind">;

export function BulkExportControls({
  inferredKind,
  results,
  isExporting,
  exportingScope,
  selectedDistretti,
  setSelectedDistretti,
  selectedComuni,
  setSelectedComuni,
  exportVeloce,
  exportScope,
  exportComuni,
  busy,
  distrettiOptions,
  comuniOptions,
  isDistrettoExportRunning,
  activeScopeKind,
}: BulkExportControlsProps) {
  return (
    <>
      {inferredKind ? (
        <div className="mt-4 rounded-xl border border-gray-100 bg-gray-50 p-4">
          <p className="text-sm font-medium text-gray-900">Esportazione</p>
          <p className="mt-3 text-sm text-gray-500">
            Una riga per intestatario.{" "}
            {inferredKind === "CF_PIVA_PARTICELLE"
              ? "Colonne: CF input · P.IVA input · Comune · Foglio · Particella · Sub"
              : "Colonne: Comune · Sezione · Foglio · Particella · Sub"}{" "}
            · Distretto · Riordino · Superfici · Esito · Trovato in esito consorzio · CCO · Link InVolture · Apri InVolture (link cliccabile nel .xlsx) · N intestatari · Rank intestatario (1/n) · CF · Tipo · Cognome · Nome · Denominazione · Ragione Sociale · Data Nascita · Luogo Nascita · Comune Residenza · Indirizzo · CAP · Telefono · Email · Deceduto
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button className="btn-secondary" type="button" disabled={busy || results.length === 0} onClick={() => void exportVeloce("csv")}>
              <DocumentIcon className="h-4 w-4" />
              {isExporting ? "Export CSV..." : "Export CSV"}
            </button>
            <button className="btn-secondary" type="button" disabled={busy || results.length === 0} onClick={() => void exportVeloce("xlsx")}>
              <DocumentIcon className="h-4 w-4" />
              {isExporting ? "Export Excel..." : "Export Excel"}
            </button>
          </div>
        </div>
      ) : null}

      <ExportScopeSection
        kind="distretti"
        options={distrettiOptions}
        selected={selectedDistretti}
        onChange={setSelectedDistretti}
        onExport={(format) => void exportScope("distretti", selectedDistretti, format)}
        busy={busy}
        exportingScope={exportingScope}
        isJobRunning={isDistrettoExportRunning && activeScopeKind === "distretti"}
      />
      <ExportScopeSection
        kind="comuni"
        options={comuniOptions}
        selected={selectedComuni}
        onChange={setSelectedComuni}
        onExport={exportComuni}
        busy={busy}
        exportingScope={exportingScope}
        isJobRunning={isDistrettoExportRunning && activeScopeKind === "comuni"}
      />
    </>
  );
}

type BulkRecentExportsProps = Pick<BulkPanelState, "distrettoExportJobs"> & Pick<BulkPanelActions, "downloadExportJob"> & Pick<BulkPanelView, "busy">;

export function BulkRecentExports({ distrettoExportJobs, downloadExportJob, busy }: BulkRecentExportsProps) {
  return (
      <div className="mt-4">
      {distrettoExportJobs.length > 0 ? (
        <div className="mt-4 rounded-xl border border-blue-100 bg-white/70 p-3">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-blue-700">Ultimi export distretti e comuni</p>
          <div className="mt-2 space-y-2">
            {distrettoExportJobs.map((job) => (
              <div key={job.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gray-100 bg-white px-3 py-2">
                <div>
                  <p className="text-sm font-medium text-gray-900">
                    {describeExportJob(job)} · {job.format.toUpperCase()}
                  </p>
                  <p className="mt-0.5 text-xs text-gray-500">
                    {job.status === "completed"
                      ? `${job.processed_rows} righe · pronto per il download`
                      : job.status === "failed"
                        ? job.error_message ?? "Export fallito"
                        : job.current_label ?? "Export in coda"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={[
                      "rounded-full px-2.5 py-1 text-xs font-semibold",
                      jobStatusToneClass(job.status),
                    ].join(" ")}
                  >
                    {job.status.toUpperCase()}
                  </span>
                  {job.status === "completed" ? (
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={busy}
                      onClick={() => downloadExportJob(job)}
                    >
                      Scarica
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
      </div>
  );
}
