import type { ComponentType, MutableRefObject, ReactNode, SVGProps } from "react";
import type { FieldError, FieldErrors, UseFormHandleSubmit, UseFormRegister, UseFormRegisterReturn } from "react-hook-form";

import { CatastoHero, CatastoMiniStat, CatastoNoticeCard, CatastoPanelHeader } from "@/components/catasto/module-chrome";
import type { ValidationRowError, WorkspaceMode } from "@/components/catasto/request-workspace-state";
import { CatastoStatusBadge } from "@/components/catasto/status-badge";
import { BatchCredentialSelector } from "@/components/elaborazioni/batch-credential-selector";
import { DocumentIcon, FolderIcon, LockIcon, RefreshIcon } from "@/components/ui/icons";
import type { CatastoComune, ElaborazioneBatchDetail, ElaborazioneRichiestaCreateInput } from "@/types/api";

type PanelIcon = ComponentType<SVGProps<SVGSVGElement>>;

export function FieldErrorMessage({ error }: { error?: FieldError }) {
  return error ? <p className="text-xs text-red-600">{error.message}</p> : null;
}

export function PanelBadge({ icon: Icon, label }: { icon: PanelIcon; label: string }) {
  return (
    <>
      <Icon className="h-3.5 w-3.5" />
      {label}
    </>
  );
}

export function FormField({ children, className, label }: { children: ReactNode; className: string; label: string }) {
  return (
    <label className={className}>
      <span className="label-caption">{label}</span>
      {children}
    </label>
  );
}

type NumericFieldProps = {
  error?: FieldError;
  label: string;
  placeholder: string;
  registration: UseFormRegisterReturn;
};

function NumericField({ error, label, placeholder, registration }: NumericFieldProps) {
  return (
    <FormField className="space-y-2" label={label}>
      <input
        className="form-control"
        inputMode="numeric"
        placeholder={placeholder}
        {...registration}
      />
      <FieldErrorMessage error={error} />
    </FormField>
  );
}

type ModeOptionButtonProps = {
  active: boolean;
  description: string;
  icon: PanelIcon;
  onClick: () => void;
  title: string;
};

export function ModeOptionButton({ active, description, icon: Icon, onClick, title }: ModeOptionButtonProps) {
  return (
    <button
      className={`rounded-[24px] border p-5 text-left transition ${active ? "border-[#1D4E35] bg-[#eef6f0] shadow-sm" : "border-gray-200 bg-white hover:border-gray-300"}`}
      onClick={onClick}
      type="button"
    >
      <div className="flex items-center gap-3">
        <div className={`rounded-2xl p-3 ${active ? "bg-[#1D4E35] text-white" : "bg-gray-100 text-gray-700"}`}>
          <Icon className="h-5 w-5" />
        </div>
        <div>
          <p className="text-base font-semibold text-gray-900">{title}</p>
          <p className="mt-1 text-sm leading-6 text-gray-600">{description}</p>
        </div>
      </div>
    </button>
  );
}

type RequestWorkspaceHeroProps = {
  batchError: string | null;
  comuni: CatastoComune[];
  draftBatch: ElaborazioneBatchDetail | null;
  file: File | null;
  mode: WorkspaceMode;
  singleError: string | null;
  validationErrors: ValidationRowError[];
};

export function RequestWorkspaceHero({
  batchError,
  comuni,
  draftBatch,
  file,
  mode,
  singleError,
  validationErrors,
}: RequestWorkspaceHeroProps) {
  return (
    <CatastoHero
      badge={<PanelBadge icon={FolderIcon} label="Nuova richiesta" />}
      title="Un solo ingresso per il modulo Catasto: scegli se lavorare una singola particella o un lotto completo."
      description="La pagina separa chiaramente i due casi d'uso ma li tiene nello stesso percorso. Prima scegli il tipo di lavoro, poi compili solo i campi rilevanti."
      actions={
        mode === "single" ? (
          singleError ? (
            <CatastoNoticeCard title="Errore visura singola" description={singleError} tone="danger" />
          ) : (
            <CatastoNoticeCard
              title="Flusso rapido"
              description="Usa la modalità singola quando hai già comune, foglio e particella e vuoi partire subito."
            />
          )
        ) : batchError ? (
          <CatastoNoticeCard title="Errore batch" description={batchError} tone="danger" />
        ) : draftBatch ? (
          <CatastoNoticeCard
            title="Bozza batch pronta"
            description={`Sono state importate ${draftBatch.total_items} righe. Rivedi l'anteprima e poi avvia.`}
            tone="success"
          />
        ) : (
          <CatastoNoticeCard
            title="Import guidato"
            description="Usa la modalità batch quando lavori da CSV o XLSX e vuoi validare l'intero lotto prima dell'avvio."
          />
        )
      }
    >
      <div className="grid gap-3 sm:grid-cols-4">
        <CatastoMiniStat eyebrow="Modalità attiva" value={mode === "single" ? "Singola" : "Batch"} description="Puoi cambiare modalità in qualsiasi momento senza uscire dalla pagina." tone="success" />
        <CatastoMiniStat eyebrow="Comuni" value={comuni.length} description="Archivio comuni disponibile per richieste puntuali." />
        <CatastoMiniStat eyebrow="File batch" value={file ? file.name : "Nessun file"} description="CSV e XLSX supportati per l'import massivo." />
        <CatastoMiniStat eyebrow="Validazione" value={validationErrors.length} description="Righe batch con errori bloccanti rilevate." tone={validationErrors.length > 0 ? "warning" : "default"} />
      </div>
    </CatastoHero>
  );
}

type SingleRequestFormProps = {
  comuni: CatastoComune[];
  errors: FieldErrors<ElaborazioneRichiestaCreateInput>;
  handleSubmit: UseFormHandleSubmit<ElaborazioneRichiestaCreateInput>;
  onSubmitSingle: (values: ElaborazioneRichiestaCreateInput) => Promise<void>;
  register: UseFormRegister<ElaborazioneRichiestaCreateInput>;
  singleBusy: boolean;
};

export function SingleRequestForm({ comuni, errors, handleSubmit, onSubmitSingle, register, singleBusy }: SingleRequestFormProps) {
  return (
    <form
      className="overflow-hidden rounded-[28px] border border-[#d9dfd6] bg-white shadow-panel"
      onSubmit={(event) => void handleSubmit(onSubmitSingle)(event)}
    >
      <CatastoPanelHeader
        badge={<PanelBadge icon={LockIcon} label="Dati richiesta" />}
        title="Parametri catastali della visura singola"
        description="Compila i campi strettamente necessari. Sezione e subalterno restano opzionali."
      />
      <div className="p-6">
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <FormField className="space-y-2 xl:col-span-2" label="Comune">
            <select className="form-control" {...register("comune", { required: "Seleziona un comune" })}>
              <option value="">Seleziona comune</option>
              {comuni.map((comune) => (
                <option key={comune.id} value={comune.nome}>
                  {comune.nome}
                </option>
              ))}
            </select>
            <FieldErrorMessage error={errors.comune} />
          </FormField>

          <FormField className="space-y-2" label="Catasto">
            <select className="form-control" {...register("catasto", { required: true })}>
              <option value="Terreni">Terreni</option>
              <option value="Terreni e Fabbricati">Terreni e Fabbricati</option>
            </select>
          </FormField>

          <NumericField
            error={errors.foglio}
            label="Foglio"
            placeholder="Es. 5"
            registration={register("foglio", {
              required: "Foglio obbligatorio",
              pattern: { value: /^\d+$/, message: "Inserisci un valore numerico" },
            })}
          />

          <NumericField
            error={errors.particella}
            label="Particella"
            placeholder="Es. 120"
            registration={register("particella", {
              required: "Particella obbligatoria",
              pattern: { value: /^\d+$/, message: "Inserisci un valore numerico" },
            })}
          />

          <NumericField
            error={errors.subalterno}
            label="Subalterno"
            placeholder="Opzionale"
            registration={register("subalterno", {
              pattern: { value: /^\d*$/, message: "Solo valori numerici" },
            })}
          />

          <FormField className="space-y-2" label="Sezione">
            <input className="form-control" placeholder="Opzionale" {...register("sezione")} />
          </FormField>

          <FormField className="space-y-2" label="Tipo visura">
            <select className="form-control" {...register("tipo_visura", { required: true })}>
              <option value="Sintetica">Sintetica</option>
              <option value="Analitica">Analitica</option>
              <option value="Completa">Completa</option>
            </select>
          </FormField>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button className="btn-primary" disabled={singleBusy || comuni.length === 0} type="submit">
            {singleBusy ? "Avvio in corso..." : "Avvia visura singola"}
          </button>
          <p className="text-xs text-gray-400">
            La richiesta crea un batch da una sola riga e parte subito se le credenziali SISTER sono presenti.
          </p>
        </div>
      </div>
    </form>
  );
}

type BatchUploadSectionProps = {
  batchBusy: boolean;
  batchCredentialIds: MutableRefObject<string[]>;
  batchName: string;
  draftBatch: ElaborazioneBatchDetail | null;
  file: File | null;
  handleUploadBatch: () => Promise<void>;
  setBatchName: (value: string) => void;
  setFile: (value: File | null) => void;
  validationErrors: ValidationRowError[];
};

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
        <CatastoPanelHeader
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
          <CatastoPanelHeader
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

type BatchPreviewPanelProps = {
  batchBusy: boolean;
  draftBatch: ElaborazioneBatchDetail;
  handleStartBatch: () => Promise<void>;
};

export function BatchPreviewPanel({ batchBusy, draftBatch, handleStartBatch }: BatchPreviewPanelProps) {
  return (
    <article className="overflow-hidden rounded-[28px] border border-[#d9dfd6] bg-white p-0 shadow-panel">
      <CatastoPanelHeader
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
                <td>{request.comune}</td>
                <td>
                  Fg.{request.foglio} Part.{request.particella}
                  {request.subalterno ? ` Sub.${request.subalterno}` : ""}
                </td>
                <td>{request.tipo_visura}</td>
                <td><CatastoStatusBadge status={request.status} /></td>
                <td>{request.error_message ?? request.current_operation ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </article>
  );
}
