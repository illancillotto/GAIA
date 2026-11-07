import { useEffect, useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";

import { useBatchRequestState, type ValidationRowError } from "@/components/catasto/request-workspace-state";
import {
  ApiError,
  createElaborazioneBatch,
  createElaborazioneRichiesta,
  getCatastoComuni,
  getElaborazioneBatches,
  startElaborazioneBatch,
} from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr } from "@/lib/presentation";
import type { CatastoBatch, CatastoComune, ElaborazioneRichiestaCreateInput } from "@/types/api";

export type WorkspaceMode = "single" | "batch" | "recent" | "autosync";

export function visureSearchMode(
  searchMode: ElaborazioneRichiestaCreateInput["search_mode"],
): "immobile" | "soggetto" {
  return searchMode === "soggetto" ? "soggetto" : "immobile";
}

export function visureImmobileComune(firstNome?: string, current?: string): string {
  if (firstNome) {
    return firstNome;
  }
  if (current) {
    return current;
  }
  return "";
}

const DEFAULT_VALUES: ElaborazioneRichiestaCreateInput = {
  search_mode: "immobile",
  comune: "",
  catasto: "Terreni e Fabbricati",
  sezione: "",
  foglio: "",
  particella: "",
  subalterno: "",
  tipo_visura: "Sintetica",
  subject_kind: "PF",
  subject_id: "",
  request_type: "ATTUALITA",
  intestazione: "",
};

export function useElaborazioneWorkspaceState(initialMode: WorkspaceMode) {
  const router = useRouter();
  const [mode, setMode] = useState<WorkspaceMode>(initialMode);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  const [comuni, setComuni] = useState<CatastoComune[]>([]);
  const [singleError, setSingleError] = useState<string | null>(null);
  const [singleBusy, setSingleBusy] = useState(false);
  const [activeBatches, setActiveBatches] = useState<CatastoBatch[]>([]);
  const [activeBatchesBusy, setActiveBatchesBusy] = useState(false);
  const [activeBatchesError, setActiveBatchesError] = useState<string | null>(null);

  return {
    router,
    mode,
    setMode,
    comuni,
    setComuni,
    singleError,
    setSingleError,
    singleBusy,
    setSingleBusy,
    activeBatches,
    setActiveBatches,
    activeBatchesBusy,
    setActiveBatchesBusy,
    activeBatchesError,
    setActiveBatchesError,
  };
}

export function useVisureRequestForm(
  setComuni: Dispatch<SetStateAction<CatastoComune[]>>,
  setSingleError: Dispatch<SetStateAction<string | null>>,
) {
  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors },
  } = useForm<ElaborazioneRichiestaCreateInput>({
    defaultValues: DEFAULT_VALUES,
  });
  const singleSearchMode = visureSearchMode(watch("search_mode"));

  useEffect(() => {
    async function loadComuni(): Promise<void> {
      const token = getStoredAccessToken();
      if (!token) return;

      try {
        const result = await getCatastoComuni(token);
        setComuni(result);
        setSingleError(null);
        if (result[0]) {
          reset({ ...DEFAULT_VALUES, search_mode: "immobile", comune: result[0].nome });
        }
      } catch (loadError) {
        setSingleError(errorMessageOr(loadError, "Errore caricamento comuni"));
      }
    }

    void loadComuni();
  }, [reset, setComuni, setSingleError]);

  return {
    register,
    handleSubmit,
    reset,
    watch,
    errors,
    singleSearchMode,
  };
}

export function useActiveBatchesPolling(
  activeBatches: CatastoBatch[],
  setActiveBatches: Dispatch<SetStateAction<CatastoBatch[]>>,
  setActiveBatchesBusy: Dispatch<SetStateAction<boolean>>,
  setActiveBatchesError: Dispatch<SetStateAction<string | null>>,
) {
  useEffect(() => {
    let cancelled = false;

    async function loadActiveBatches(): Promise<void> {
      const token = getStoredAccessToken();
      if (!token) {
        setActiveBatches([]);
        return;
      }

      setActiveBatchesBusy(true);

      try {
        const [pendingBatches, processingBatches] = await Promise.all([
          getElaborazioneBatches(token, "pending"),
          getElaborazioneBatches(token, "processing"),
        ]);
        if (cancelled) {
          return;
        }
        const merged = [...processingBatches, ...pendingBatches]
          .sort((left, right) => {
            const leftTime = new Date(left.started_at ?? left.created_at).getTime();
            const rightTime = new Date(right.started_at ?? right.created_at).getTime();
            return rightTime - leftTime;
          })
          .slice(0, 6);
        setActiveBatches(merged);
        setActiveBatchesError(null);
      } catch (loadError) {
        if (cancelled) {
          return;
        }
        setActiveBatchesError(errorMessageOr(loadError, "Errore caricamento elaborazioni in corso"));
      } finally {
        if (!cancelled) {
          setActiveBatchesBusy(false);
        }
      }
    }

    void loadActiveBatches();
    const intervalId = window.setInterval(() => {
      void loadActiveBatches();
    }, 10000);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [setActiveBatches, setActiveBatchesBusy, setActiveBatchesError]);

  const activeBatchesSummary = useMemo(() => {
    const pending = activeBatches.filter((batch) => batch.status === "pending").length;
    const processing = activeBatches.filter((batch) => batch.status === "processing").length;
    return { pending, processing, total: activeBatches.length };
  }, [activeBatches]);

  return activeBatchesSummary;
}

export type ElaborazioneWorkspaceState = ReturnType<typeof useElaborazioneWorkspaceState>;
export type BatchRequestState = ReturnType<typeof useBatchRequestState>;
export type VisureRequestForm = ReturnType<typeof useVisureRequestForm>;
export type ActiveBatchesSummary = ReturnType<typeof useActiveBatchesPolling>;

export function createSingleRequestActions(
  workspace: ElaborazioneWorkspaceState,
  form: VisureRequestForm,
  onOpenBatch: ((batchId: string) => void) | undefined,
) {
  function openBatch(batchId: string): void {
    if (onOpenBatch) {
      onOpenBatch(batchId);
    } else {
      workspace.router.push(`/elaborazioni/batches/${batchId}`);
    }
  }

  function selectImmobileSearch(): void {
    form.reset({ ...form.watch(), search_mode: "immobile", comune: visureImmobileComune(workspace.comuni[0]?.nome, form.watch("comune")) });
  }

  function selectSoggettoSearch(): void {
    form.reset({ ...form.watch(), search_mode: "soggetto" });
  }

  async function onSubmitSingle(values: ElaborazioneRichiestaCreateInput): Promise<void> {
    const token = getStoredAccessToken();
    if (!token) return;

    workspace.setSingleBusy(true);
    try {
      const batch = await createElaborazioneRichiesta(token, {
        ...values,
        search_mode: visureSearchMode(values.search_mode),
        sezione: values.sezione?.trim() || undefined,
        subalterno: values.subalterno?.trim() || undefined,
        comune: values.comune?.trim() || undefined,
        catasto: values.catasto?.trim() || undefined,
        foglio: values.foglio?.trim() || undefined,
        particella: values.particella?.trim() || undefined,
        subject_id: values.subject_id?.trim() || undefined,
        subject_kind: values.subject_kind?.trim() as "PF" | "PNF" | undefined,
        request_type: values.request_type?.trim() as "ATTUALITA" | "STORICA" | undefined,
        intestazione: values.intestazione?.trim() || undefined,
      });
      workspace.setSingleError(null);
      openBatch(batch.id);
    } catch (submitError) {
      workspace.setSingleError(errorMessageOr(submitError, "Errore avvio visura singola"));
      workspace.setSingleBusy(false);
    }
  }

  return {
    openBatch,
    selectImmobileSearch,
    selectSoggettoSearch,
    onSubmitSingle,
  };
}

export function createBatchRequestActions(batchState: BatchRequestState, openBatch: (batchId: string) => void) {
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
      batchState.setBatchError(errorMessageOr(uploadError, "Errore upload batch"));
    } finally {
      batchState.setBatchBusy(false);
    }
  }

  async function handleStartBatch(): Promise<void> {
    const token = getStoredAccessToken();
    if (!token || !batchState.draftBatch) return;

    batchState.setBatchBusy(true);
    try {
      await startElaborazioneBatch(token, batchState.draftBatch.id);
      openBatch(batchState.draftBatch.id);
    } catch (startError) {
      batchState.setBatchError(errorMessageOr(startError, "Errore avvio batch"));
      batchState.setBatchBusy(false);
    }
  }

  return {
    handleUploadBatch,
    handleStartBatch,
  };
}

export type SingleRequestActions = ReturnType<typeof createSingleRequestActions>;
export type BatchRequestActions = ReturnType<typeof createBatchRequestActions>;
