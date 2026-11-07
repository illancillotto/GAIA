import { FormField, PanelBadge } from "@/components/catasto/request-workspace-sections";
import { BatchCredentialSelector } from "@/components/elaborazioni/batch-credential-selector";
import { ElaborazioneHero, ElaborazioneMiniStat, ElaborazioneNoticeCard, ElaborazionePanelHeader } from "@/components/elaborazioni/module-chrome";
import type {
  ActiveBatchesSummary,
  BatchRequestActions,
  BatchRequestState,
  ElaborazioneWorkspaceState,
} from "@/components/elaborazioni/request-workspace-state";
import { ElaborazioneStatusBadge } from "@/components/elaborazioni/status-badge";
import { DocumentIcon, FolderIcon, RefreshIcon } from "@/components/ui/icons";
import type { ElaborazioneBatchDetail } from "@/types/api";

type RequestWorkspaceNoticeProps = Pick<ElaborazioneWorkspaceState, "mode" | "singleError"> &
  Pick<BatchRequestState, "batchError" | "draftBatch"> & {
    embedded: boolean;
  };

function RequestWorkspaceNotice({ batchError, draftBatch, embedded, mode, singleError }: RequestWorkspaceNoticeProps) {
  return mode === "single" ? (
    singleError ? (
      <ElaborazioneNoticeCard compact={embedded} title="Errore visura singola" description={singleError} tone="danger" />
    ) : (
      <ElaborazioneNoticeCard
        compact={embedded}
        title="Flusso rapido"
        description="Usa la modalità singola quando hai già comune, foglio e particella e vuoi partire subito."
      />
    )
  ) : mode === "autosync" ? (
    <ElaborazioneNoticeCard compact={embedded} title="Sincronizzazione continua" description="Configura pool, priorità e SLA nel pannello operativo." />
  ) : batchError ? (
    <ElaborazioneNoticeCard compact={embedded} title="Errore batch" description={batchError} tone="danger" />
  ) : draftBatch ? (
    <ElaborazioneNoticeCard
      compact={embedded}
      title="Bozza batch pronta"
      description={`Sono state importate ${draftBatch.total_items} righe. Rivedi l'anteprima e poi avvia.`}
      tone="success"
    />
  ) : (
    <ElaborazioneNoticeCard
      compact={embedded}
      title="Import guidato"
      description="Usa la modalità batch quando lavori da CSV o XLSX e vuoi validare l'intero lotto prima dell'avvio."
    />
  );
}

type RequestWorkspaceHeroProps = Pick<ElaborazioneWorkspaceState, "comuni" | "mode" | "singleError"> &
  Pick<BatchRequestState, "batchError" | "draftBatch" | "validationErrors"> & {
    activeBatchesSummary: ActiveBatchesSummary;
    embedded: boolean;
  };

export function RequestWorkspaceHero({
  activeBatchesSummary,
  batchError,
  comuni,
  draftBatch,
  embedded,
  mode,
  singleError,
  validationErrors,
}: RequestWorkspaceHeroProps) {
  return (
    <ElaborazioneHero
      compact={embedded}
      badge={<PanelBadge icon={FolderIcon} label="Elaborazioni massive Catasto" />}
      title={
        embedded
          ? "Elaborazioni massive Catasto"
          : "Un solo ingresso per il runtime elaborazioni: scegli se lavorare una singola richiesta o un lotto completo."
      }
      description={
        embedded
          ? "Crea visure singole o lotti da file (CSV/XLSX), valida e avvia le elaborazioni."
          : "La pagina separa chiaramente i due casi d'uso ma li tiene nello stesso percorso. Prima scegli il tipo di lavoro, poi compili solo i campi rilevanti."
      }
      actions={
        <RequestWorkspaceNotice
          batchError={batchError}
          draftBatch={draftBatch}
          embedded={embedded}
          mode={mode}
          singleError={singleError}
        />
      }
    >
      <div className="grid gap-3 sm:grid-cols-4">
        <ElaborazioneMiniStat compact={embedded} eyebrow="Modalità attiva" value={mode === "single" ? "Singola" : mode === "batch" ? "Batch" : mode === "recent" ? "Recenti" : "AutoSync"} description="Puoi cambiare modalità in qualsiasi momento senza uscire dalla pagina." tone="success" />
        <ElaborazioneMiniStat compact={embedded} eyebrow="Comuni" value={comuni.length} description="Archivio comuni disponibile per richieste puntuali." />
        <ElaborazioneMiniStat compact={embedded} eyebrow="Elaborazioni attive" value={activeBatchesSummary.total} description={activeBatchesSummary.total > 0 ? `${activeBatchesSummary.processing} in lavorazione · ${activeBatchesSummary.pending} in attesa` : "Nessuna elaborazione aperta per l'utente corrente."} />
        <ElaborazioneMiniStat compact={embedded} eyebrow={mode === "autosync" ? "Copertura" : "Validazione"} value={mode === "autosync" ? "4 scope" : validationErrors.length} description={mode === "autosync" ? "Ruolo prioritario, poi consorzio e anagrafe." : "Righe batch con errori bloccanti rilevate."} tone={validationErrors.length > 0 ? "warning" : "default"} />
      </div>
    </ElaborazioneHero>
  );
}

type BatchUploadSectionProps = Pick<
  BatchRequestState,
  "batchBusy" | "batchCredentialIds" | "batchName" | "draftBatch" | "file" | "setBatchName" | "setFile" | "validationErrors"
> &
  Pick<BatchRequestActions, "handleUploadBatch">;

export function BatchUploadSection({
  batchBusy,
  batchCredentialIds,
  batchName,
  draftBatch,
  file,
  handleUploadBatch,
  setBatchName,
  setFile,
  validationErrors,
}: BatchUploadSectionProps) {
  return (
    <>
      <article className="overflow-hidden rounded-[28px] border border-[#d9dfd6] bg-white shadow-panel">
        <ElaborazionePanelHeader
          badge={<PanelBadge icon={DocumentIcon} label="Sorgente dati" />}
          title="Caricamento file e validazione preliminare"
          description="Il batch viene validato subito, ma non parte finché non premi Avvia batch."
        />
        <div className="p-6">
          <div className="grid gap-4 md:grid-cols-[1.2fr,1fr]">
            <FormField className="space-y-2" label="Nome batch">
              <input
                className="form-control"
                onChange={(event) => setBatchName(event.target.value)}
                placeholder="Lotto marzo 2026"
                value={batchName}
              />
            </FormField>
            <FormField className="space-y-2" label="File CSV / XLSX">
              <input
                accept=".csv,.xlsx"
                className="form-control py-2"
                onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                type="file"
              />
            </FormField>
          </div>
          <BatchCredentialSelector
            disabled={batchBusy || Boolean(draftBatch)}
            selectionRef={batchCredentialIds}
          />
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button className="btn-primary" disabled={batchBusy || !file} onClick={() => void handleUploadBatch()} type="button">
              {batchBusy ? "Validazione..." : "Carica e valida"}
            </button>
            <a className="btn-secondary" download href="/catasto-template.csv">
              Scarica template CSV
            </a>
            <span className="text-xs text-gray-400">Il batch resta `pending` finché non confermi l’avvio.</span>
          </div>
        </div>
      </article>

      {validationErrors.length > 0 ? (
        <article className="overflow-hidden rounded-[28px] border border-red-100 bg-white shadow-panel">
          <ElaborazionePanelHeader
            badge={<PanelBadge icon={RefreshIcon} label="Validazione" />}
            title="Righe da correggere prima dell'avvio"
            description="Ogni errore è bloccante. Correggi il file e ripeti l'upload."
          />
          <div className="space-y-3 p-6">
            {validationErrors.map((item) => (
              <div key={item.row_index} className="rounded-lg border border-red-100 bg-red-50 px-4 py-3">
                <p className="text-sm font-medium text-red-800">Riga {item.row_index}</p>
                <p className="mt-1 text-sm text-red-700">{item.errors.join(" ")}</p>
              </div>
            ))}
          </div>
        </article>
      ) : null}
    </>
  );
}

type BatchPreviewPanelProps = Pick<BatchRequestState, "batchBusy"> &
  Pick<BatchRequestActions, "handleStartBatch"> & {
    draftBatch: ElaborazioneBatchDetail;
  };

export function BatchPreviewPanel({ batchBusy, draftBatch, handleStartBatch }: BatchPreviewPanelProps) {
  return (
    <article className="overflow-hidden rounded-[28px] border border-[#d9dfd6] bg-white p-0 shadow-panel">
      <ElaborazionePanelHeader
        badge={<PanelBadge icon={FolderIcon} label="Preview batch" />}
        title={draftBatch.name ?? draftBatch.id}
        description={`${draftBatch.total_items} righe importate${draftBatch.skipped_items > 0 ? ` · ${draftBatch.skipped_items} record saltati` : ""}`}
        actions={
          <button className="btn-primary" disabled={batchBusy} onClick={() => void handleStartBatch()} type="button">
            Avvia batch
          </button>
        }
      />
      <div className="overflow-x-auto">
        <table className="data-table">
          <thead>
            <tr>
              <th>Riga</th>
              <th>Comune</th>
              <th>Riferimento</th>
              <th>Tipo</th>
              <th>Stato</th>
              <th>Note</th>
            </tr>
          </thead>
          <tbody>
            {draftBatch.requests.map((request) => (
              <tr key={request.id}>
                <td>{request.row_index}</td>
                <td>{request.search_mode === "soggetto" ? `${request.subject_kind ?? "SOGGETTO"} ${request.subject_id ?? ""}` : request.comune}</td>
                <td>
                  {request.search_mode === "soggetto" ? (
                    <>
                      {request.request_type ?? "ATTUALITA"}
                      {request.intestazione ? ` · ${request.intestazione}` : ""}
                    </>
                  ) : (
                    <>
                      Fg.{request.foglio} Part.{request.particella}
                      {request.subalterno ? ` Sub.${request.subalterno}` : ""}
                    </>
                  )}
                </td>
                <td>{request.tipo_visura}</td>
                <td><ElaborazioneStatusBadge status={request.status} /></td>
                <td>{request.error_message ?? request.current_operation ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </article>
  );
}
