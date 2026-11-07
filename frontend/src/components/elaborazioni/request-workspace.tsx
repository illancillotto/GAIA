"use client";

import type { ComponentType, SVGProps } from "react";

import { ProtectedPage } from "@/components/app/protected-page";
import { FieldErrorMessage, PanelBadge } from "@/components/catasto/request-workspace-sections";
import { useBatchRequestState } from "@/components/catasto/request-workspace-state";
import { ElaborazionePanelHeader } from "@/components/elaborazioni/module-chrome";
import { ElaborazioneActiveBatchesPanel } from "@/components/elaborazioni/active-batches-panel";
import { ContinuousCatastoSyncPanel } from "@/components/elaborazioni/continuous-catasto-sync-panel";
import { RecentBatchesPanel } from "@/components/elaborazioni/recent-batches-panel";
import {
  BatchPreviewPanel,
  BatchUploadSection,
  RequestWorkspaceHero,
} from "@/components/elaborazioni/request-workspace-sections";
import {
  createBatchRequestActions,
  createSingleRequestActions,
  useActiveBatchesPolling,
  useElaborazioneWorkspaceState,
  useVisureRequestForm,
  type WorkspaceMode,
} from "@/components/elaborazioni/request-workspace-state";
import { DocumentIcon, FolderIcon, LockIcon, RefreshIcon, SearchIcon } from "@/components/ui/icons";

export { visureImmobileComune, visureSearchMode } from "@/components/elaborazioni/request-workspace-state";

type ElaborazioneRequestWorkspaceProps = {
  initialMode?: WorkspaceMode;
  embedded?: boolean;
  onOpenBatch?: (batchId: string) => void;
};

type FlowChoice = {
  mode: WorkspaceMode;
  title: string;
  description: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
};

const FLOW_CHOICES: FlowChoice[] = [
  {
    mode: "autosync",
    title: "AutoSync a ruolo",
    description: "Scarico continuo visure delle particelle a ruolo, con retry automatici.",
    icon: RefreshIcon,
  },
  {
    mode: "recent",
    title: "Batch recenti",
    description: "Ultimi lotti creati dall'utente corrente delle visure.",
    icon: FolderIcon,
  },
  {
    mode: "batch",
    title: "Import batch",
    description: "Più righe da file, validazione e preview prima del run.",
    icon: DocumentIcon,
  },
  {
    mode: "single",
    title: "Visura singola",
    description: "Un immobile o una particella, avvio immediato.",
    icon: SearchIcon,
  },
];

type FlowChoiceCardProps = {
  active: boolean;
  choice: FlowChoice;
  onSelect: (mode: WorkspaceMode) => void;
};

function FlowChoiceCard({ active, choice, onSelect }: FlowChoiceCardProps) {
  const Icon = choice.icon;
  return (
    <button
      className={`rounded-[24px] border p-5 text-left transition ${active ? "border-[#1D4E35] bg-[#eef6f0] shadow-sm" : "border-gray-200 bg-white hover:border-gray-300"}`}
      onClick={() => onSelect(choice.mode)}
      type="button"
    >
      <div className="flex items-center gap-3">
        <div className={`rounded-2xl p-3 ${active ? "bg-[#1D4E35] text-white" : "bg-gray-100 text-gray-700"}`}>
          <Icon className="h-5 w-5" />
        </div>
        <div>
          <p className="text-base font-semibold text-gray-900">{choice.title}</p>
          <p className="mt-1 text-sm leading-6 text-gray-600">{choice.description}</p>
        </div>
      </div>
    </button>
  );
}

type SearchModeOptionProps = {
  active: boolean;
  title: string;
  description: string;
  onSelect: () => void;
};

function SearchModeOption({ active, title, description, onSelect }: SearchModeOptionProps) {
  return (
    <button
      className={`rounded-[20px] border px-4 py-4 text-left transition ${active ? "border-[#1D4E35] bg-[#eef6f0]" : "border-gray-200 bg-white hover:border-gray-300"}`}
      onClick={onSelect}
      type="button"
    >
      <p className="text-sm font-semibold text-gray-900">{title}</p>
      <p className="mt-1 text-sm text-gray-600">{description}</p>
    </button>
  );
}

export function ElaborazioneRequestWorkspace({
  initialMode = "single",
  embedded = false,
  onOpenBatch,
}: ElaborazioneRequestWorkspaceProps) {
  const workspace = useElaborazioneWorkspaceState(initialMode);
  const batchState = useBatchRequestState();
  const form = useVisureRequestForm(workspace.setComuni, workspace.setSingleError);
  const activeBatchesSummary = useActiveBatchesPolling(
    workspace.activeBatches,
    workspace.setActiveBatches,
    workspace.setActiveBatchesBusy,
    workspace.setActiveBatchesError,
  );
  const singleActions = createSingleRequestActions(workspace, form, onOpenBatch);
  const batchActions = createBatchRequestActions(batchState, singleActions.openBatch);

  const content = (
    <>
      <RequestWorkspaceHero {...workspace} {...batchState} activeBatchesSummary={activeBatchesSummary} embedded={embedded} />

      <article className="overflow-hidden rounded-[28px] border border-[#d9dfd6] bg-white shadow-panel">
        <ElaborazionePanelHeader
          badge={<PanelBadge icon={RefreshIcon} label="Scelta del flusso" />}
          title="Scegli come vuoi lavorare"
          description="La modalità singola è pensata per una richiesta veloce. La modalità batch è pensata per import, controllo e avvio massivo."
        />
        <div className="grid gap-4 p-6 md:grid-cols-4" data-testid="visure-flow-choice">
          {FLOW_CHOICES.map((choice) => (
            <FlowChoiceCard key={choice.mode} active={workspace.mode === choice.mode} choice={choice} onSelect={workspace.setMode} />
          ))}
        </div>
      </article>

      {workspace.mode === "single" ? (
        <>
          <form
            className="overflow-hidden rounded-[28px] border border-[#d9dfd6] bg-white shadow-panel"
            onSubmit={(event) => void form.handleSubmit(singleActions.onSubmitSingle)(event)}
          >
            <ElaborazionePanelHeader
              badge={<PanelBadge icon={LockIcon} label="Dati richiesta" />}
              title="Parametri catastali della visura singola"
              description="Puoi avviare una visura per immobile oppure una ricerca per soggetto PF/PNF. Il form mostra solo i campi utili al flusso selezionato."
            />
            <div className="p-6">
              <div className="mb-6 grid gap-4 md:grid-cols-2">
                <SearchModeOption
                  active={form.singleSearchMode === "immobile"}
                  title="Ricerca per immobile"
                  description="Comune, foglio, particella e subalterno opzionale."
                  onSelect={singleActions.selectImmobileSearch}
                />
                <SearchModeOption
                  active={form.singleSearchMode === "soggetto"}
                  title="Ricerca per soggetto"
                  description="Persona fisica o giuridica con CF/P.IVA e richiesta attualità/storica."
                  onSelect={singleActions.selectSoggettoSearch}
                />
              </div>

              <input type="hidden" {...form.register("search_mode")} />

              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {form.singleSearchMode === "immobile" ? (
                  <>
                    <label className="space-y-2 xl:col-span-2">
                      <span className="label-caption">Comune</span>
                      <select className="form-control" {...form.register("comune", { required: "Seleziona un comune" })}>
                        <option value="">Seleziona comune</option>
                        {workspace.comuni.map((comune) => (
                          <option key={comune.id} value={comune.nome}>
                            {comune.nome}
                          </option>
                        ))}
                      </select>
                      <FieldErrorMessage error={form.errors.comune} />
                    </label>

                    <label className="space-y-2">
                      <span className="label-caption">Catasto</span>
                      <select className="form-control" {...form.register("catasto")}>
                        <option value="Terreni">Terreni</option>
                        <option value="Terreni e Fabbricati">Terreni e Fabbricati</option>
                      </select>
                    </label>

                    <label className="space-y-2">
                      <span className="label-caption">Foglio</span>
                      <input
                        className="form-control"
                        inputMode="numeric"
                        placeholder="Es. 5"
                        {...form.register("foglio", {
                          required: "Foglio obbligatorio",
                          pattern: { value: /^\d+$/, message: "Inserisci un valore numerico" },
                        })}
                      />
                      <FieldErrorMessage error={form.errors.foglio} />
                    </label>

                    <label className="space-y-2">
                      <span className="label-caption">Particella</span>
                      <input
                        className="form-control"
                        inputMode="numeric"
                        placeholder="Es. 120"
                        {...form.register("particella", {
                          required: "Particella obbligatoria",
                          pattern: { value: /^\d+$/, message: "Inserisci un valore numerico" },
                        })}
                      />
                      <FieldErrorMessage error={form.errors.particella} />
                    </label>

                    <label className="space-y-2">
                      <span className="label-caption">Subalterno</span>
                      <input
                        className="form-control"
                        inputMode="numeric"
                        placeholder="Opzionale"
                        {...form.register("subalterno", {
                          pattern: { value: /^\d*$/, message: "Solo valori numerici" },
                        })}
                      />
                      <FieldErrorMessage error={form.errors.subalterno} />
                    </label>

                    <label className="space-y-2">
                      <span className="label-caption">Sezione</span>
                      <input className="form-control" placeholder="Opzionale" {...form.register("sezione")} />
                    </label>
                  </>
                ) : (
                  <>
                    <label className="space-y-2">
                      <span className="label-caption">Tipo soggetto</span>
                      <select className="form-control" {...form.register("subject_kind")}>
                        <option value="PF">Persona fisica</option>
                        <option value="PNF">Persona giuridica</option>
                      </select>
                    </label>

                    <label className="space-y-2 xl:col-span-2">
                      <span className="label-caption">Codice fiscale / Partita IVA</span>
                      <input
                        className="form-control"
                        placeholder="RSSMRA80A01H501U oppure 01234567890"
                        {...form.register("subject_id", {
                          required: "Identificativo soggetto obbligatorio",
                        })}
                      />
                      <FieldErrorMessage error={form.errors.subject_id} />
                    </label>

                    <label className="space-y-2">
                      <span className="label-caption">Tipo richiesta</span>
                      <select className="form-control" {...form.register("request_type")}>
                        <option value="ATTUALITA">Attualità</option>
                        <option value="STORICA">Storica</option>
                      </select>
                    </label>

                    <label className="space-y-2 xl:col-span-2">
                      <span className="label-caption">Intestazione</span>
                      <input
                        className="form-control"
                        placeholder="Opzionale, utile per identificazione e naming documento"
                        {...form.register("intestazione")}
                      />
                    </label>
                  </>
                )}

                <label className="space-y-2">
                  <span className="label-caption">Tipo visura</span>
                  <select className="form-control" {...form.register("tipo_visura", { required: true })}>
                      <option value="Sintetica">Sintetica</option>
                      <option value="Analitica">Analitica</option>
                      <option value="Completa">Completa</option>
                  </select>
                </label>
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <button className="btn-primary" disabled={workspace.singleBusy || (form.singleSearchMode === "immobile" && workspace.comuni.length === 0)} type="submit">
                  {workspace.singleBusy ? "Avvio in corso..." : form.singleSearchMode === "soggetto" ? "Avvia ricerca soggetto" : "Avvia visura singola"}
                </button>
                <p className="text-xs text-gray-400">
                  La richiesta crea un batch da una sola riga e parte subito se le credenziali runtime sono presenti.
                </p>
              </div>
            </div>
          </form>

          <ElaborazioneActiveBatchesPanel
            activeBatches={workspace.activeBatches}
            activeBatchesBusy={workspace.activeBatchesBusy}
            activeBatchesError={workspace.activeBatchesError}
            embedded={embedded}
          />
        </>
      ) : workspace.mode === "batch" ? (
        <>
          <BatchUploadSection {...batchState} handleUploadBatch={batchActions.handleUploadBatch} />

          {batchState.draftBatch ? (
            <BatchPreviewPanel
              batchBusy={batchState.batchBusy}
              draftBatch={batchState.draftBatch}
              handleStartBatch={batchActions.handleStartBatch}
            />
          ) : null}
        </>
      ) : workspace.mode === "autosync" ? (
        <ContinuousCatastoSyncPanel />
      ) : (
        <RecentBatchesPanel />
      )}
    </>
  );


  if (embedded) {
    return <div className="space-y-6">{content}</div>;
  }

  return (
    <ProtectedPage
      title="Elaborazioni massive Catasto"
      description="Punto di ingresso operativo per visure singole e batch catasto."
      breadcrumb="Elaborazioni / Massive Catasto"
    >
      {content}
    </ProtectedPage>
  );
}
