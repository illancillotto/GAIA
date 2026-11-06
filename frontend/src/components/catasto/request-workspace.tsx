"use client";

import { ProtectedPage } from "@/components/app/protected-page";
import { CatastoPanelHeader } from "@/components/catasto/module-chrome";
import {
  BatchPreviewPanel,
  BatchUploadSection,
  ModeOptionButton,
  PanelBadge,
  RequestWorkspaceHero,
  SingleRequestForm,
} from "@/components/catasto/request-workspace-sections";
import {
  createBatchUploadActions,
  createRequestLaunchActions,
  useBatchRequestState,
  useRequestWorkspaceState,
  useSingleRequestForm,
  type WorkspaceMode,
} from "@/components/catasto/request-workspace-state";
import { DocumentIcon, RefreshIcon, SearchIcon } from "@/components/ui/icons";

const MODE_OPTIONS = [
  {
    mode: "single",
    description: "Un immobile o una particella, avvio immediato.",
    icon: SearchIcon,
    title: "Visura singola",
  },
  {
    mode: "batch",
    description: "Più righe da file, validazione e preview prima del run.",
    icon: DocumentIcon,
    title: "Import batch",
  },
] as const;

type RequestWorkspaceProps = {
  initialMode?: WorkspaceMode;
};

export function CatastoRequestWorkspace({ initialMode = "single" }: RequestWorkspaceProps) {
  const workspace = useRequestWorkspaceState(initialMode);
  const batchState = useBatchRequestState();
  const form = useSingleRequestForm(workspace.setComuni, workspace.setSingleError);
  const launchActions = createRequestLaunchActions(workspace, batchState);
  const uploadActions = createBatchUploadActions(batchState);

  return (
    <ProtectedPage
      title={workspace.isElaborazioni ? "Nuova elaborazione" : "Nuova richiesta Catasto"}
      description={
        workspace.isElaborazioni
          ? "Punto di ingresso operativo per batch e richieste singole."
          : "Un unico punto di ingresso per visura puntuale e import massivo."
      }
      breadcrumb={workspace.isElaborazioni ? "Elaborazioni / Nuova richiesta" : "Catasto / Nuova richiesta"}
    >
      <RequestWorkspaceHero
        batchError={batchState.batchError}
        comuni={workspace.comuni}
        draftBatch={batchState.draftBatch}
        file={batchState.file}
        mode={workspace.mode}
        singleError={workspace.singleError}
        validationErrors={batchState.validationErrors}
      />

      <article className="overflow-hidden rounded-[28px] border border-[#d9dfd6] bg-white shadow-panel">
        <CatastoPanelHeader
          badge={<PanelBadge icon={RefreshIcon} label="Scelta del flusso" />}
          title="Scegli come vuoi lavorare"
          description="La modalità singola è pensata per una richiesta veloce. La modalità batch è pensata per import, controllo e avvio massivo."
        />
        <div className="grid gap-4 p-6 md:grid-cols-2">
          {MODE_OPTIONS.map((option) => (
            <ModeOptionButton
              active={workspace.mode === option.mode}
              description={option.description}
              icon={option.icon}
              key={option.mode}
              onClick={() => workspace.setMode(option.mode)}
              title={option.title}
            />
          ))}
        </div>
      </article>

      {workspace.mode === "single" ? (
        <SingleRequestForm
          comuni={workspace.comuni}
          errors={form.errors}
          handleSubmit={form.handleSubmit}
          onSubmitSingle={launchActions.onSubmitSingle}
          register={form.register}
          singleBusy={workspace.singleBusy}
        />
      ) : (
        <>
          <BatchUploadSection
            batchBusy={batchState.batchBusy}
            batchCredentialIds={batchState.batchCredentialIds}
            batchName={batchState.batchName}
            draftBatch={batchState.draftBatch}
            file={batchState.file}
            handleUploadBatch={uploadActions.handleUploadBatch}
            setBatchName={batchState.setBatchName}
            setFile={batchState.setFile}
            validationErrors={batchState.validationErrors}
          />

          {batchState.draftBatch ? (
            <BatchPreviewPanel
              batchBusy={batchState.batchBusy}
              draftBatch={batchState.draftBatch}
              handleStartBatch={launchActions.handleStartBatch}
            />
          ) : null}
        </>
      )}
    </ProtectedPage>
  );
}
