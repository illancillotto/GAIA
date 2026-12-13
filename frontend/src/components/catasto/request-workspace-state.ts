import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useForm } from "react-hook-form";

import { ApiError, createElaborazioneBatch, createElaborazioneRichiesta, getCatastoComuni, startElaborazioneBatch } from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import type { CatastoComune, ElaborazioneBatchDetail, ElaborazioneRichiestaCreateInput } from "@/types/api";

export type ValidationRowError = {
  row_index: number;
  errors: string[];
};

export type WorkspaceMode = "single" | "batch";

const DEFAULT_VALUES: ElaborazioneRichiestaCreateInput = {
  comune: "",
  catasto: "Terreni e Fabbricati",
  sezione: "",
  foglio: "",
  particella: "",
  subalterno: "",
  tipo_visura: "Sintetica",
};

export function useRequestWorkspaceState(initialMode: WorkspaceMode) {
  const pathname = usePathname();
  const router = useRouter();
  const [mode, setMode] = useState<WorkspaceMode>(initialMode);
  const isElaborazioni = pathname.startsWith("/elaborazioni");

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  const [comuni, setComuni] = useState<CatastoComune[]>([]);
  const [singleError, setSingleError] = useState<string | null>(null);
  const [singleBusy, setSingleBusy] = useState(false);

  return {
    router,
    mode,
    setMode,
    isElaborazioni,
    comuni,
    setComuni,
    singleError,
    setSingleError,
    singleBusy,
    setSingleBusy,
  };
}

export function useBatchRequestState() {
  const [batchName, setBatchName] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [draftBatch, setDraftBatch] = useState<ElaborazioneBatchDetail | null>(null);
  const [validationErrors, setValidationErrors] = useState<ValidationRowError[]>([]);
  const [batchError, setBatchError] = useState<string | null>(null);
  const [batchBusy, setBatchBusy] = useState(false);
  const batchCredentialIds = useRef<string[]>([]);

  return {
    batchName,
    setBatchName,
    file,
    setFile,
    draftBatch,
    setDraftBatch,
    validationErrors,
    setValidationErrors,
    batchError,
    setBatchError,
    batchBusy,
    setBatchBusy,
    batchCredentialIds,
  };
}

export function useSingleRequestForm(
  setComuni: Dispatch<SetStateAction<CatastoComune[]>>,
  setSingleError: Dispatch<SetStateAction<string | null>>,
) {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ElaborazioneRichiestaCreateInput>({
    defaultValues: DEFAULT_VALUES,
  });

  useEffect(() => {
    async function loadComuni(): Promise<void> {
      const token = getStoredAccessToken();
      if (!token) return;

      try {
        const result = await getCatastoComuni(token);
        setComuni(result);
        setSingleError(null);
        if (result[0]) {
          reset({ ...DEFAULT_VALUES, comune: result[0].nome });
        }
      } catch (loadError) {
        setSingleError(loadError instanceof Error ? loadError.message : "Errore caricamento comuni");
      }
    }

    void loadComuni();
  }, [reset, setComuni, setSingleError]);

  return {
    register,
    handleSubmit,
    errors,
  };
}

type RequestWorkspaceState = ReturnType<typeof useRequestWorkspaceState>;
type BatchRequestState = ReturnType<typeof useBatchRequestState>;

export function createRequestLaunchActions(workspace: RequestWorkspaceState, batchState: BatchRequestState) {
  async function onSubmitSingle(values: ElaborazioneRichiestaCreateInput): Promise<void> {
    const token = getStoredAccessToken();
    if (!token) return;

    workspace.setSingleBusy(true);
    try {
      const batch = await createElaborazioneRichiesta(token, {
        ...values,
        sezione: values.sezione?.trim() || undefined,
        subalterno: values.subalterno?.trim() || undefined,
      });
      workspace.setSingleError(null);
      workspace.router.push(`/elaborazioni/batches/${batch.id}`);
    } catch (submitError) {
      workspace.setSingleError(submitError instanceof Error ? submitError.message : "Errore avvio visura singola");
      workspace.setSingleBusy(false);
    }
  }

  async function handleStartBatch(): Promise<void> {
    const token = getStoredAccessToken();
    if (!token || !batchState.draftBatch) return;

    batchState.setBatchBusy(true);
    try {
      await startElaborazioneBatch(token, batchState.draftBatch.id);
      workspace.router.push(`/elaborazioni/batches/${batchState.draftBatch.id}`);
    } catch (startError) {
      batchState.setBatchError(startError instanceof Error ? startError.message : "Errore avvio batch");
      batchState.setBatchBusy(false);
    }
  }

  return {
    onSubmitSingle,
    handleStartBatch,
  };
}

export function createBatchUploadActions(batchState: BatchRequestState) {
  async function handleUploadBatch(): Promise<void> {
    const token = getStoredAccessToken();
    if (!token || !batchState.file) return;

    batchState.setBatchBusy(true);
    try {
      const createdBatch = await createElaborazioneBatch(token, batchState.file, batchState.batchName, batchState.batchCredentialIds.current);
      batchState.setDraftBatch(createdBatch);
      batchState.setValidationErrors([]);
      batchState.setBatchError(null);
    } catch (uploadError) {
      if (
        uploadError instanceof ApiError &&
        uploadError.detailData &&
        typeof uploadError.detailData === "object" &&
        "errors" in uploadError.detailData
      ) {
        const detail = uploadError.detailData as { errors?: ValidationRowError[] };
        batchState.setValidationErrors(detail.errors ?? []);
      } else {
        batchState.setValidationErrors([]);
      }
      batchState.setDraftBatch(null);
      batchState.setBatchError(uploadError instanceof Error ? uploadError.message : "Errore upload batch");
    } finally {
      batchState.setBatchBusy(false);
    }
  }

  return {
    handleUploadBatch,
  };
}
