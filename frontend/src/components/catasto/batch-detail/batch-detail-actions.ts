import {
  cancelElaborazioneBatch,
  downloadElaborazioneBatchZipBlob,
  retryFailedElaborazioneBatch,
  solveElaborazioneCaptcha,
  skipElaborazioneCaptcha,
  startElaborazioneBatch,
} from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr } from "@/lib/presentation";
import type { ElaborazioneBatchDetail } from "@/types/api";

import type { BatchDetailState } from "./use-batch-detail";

type CaptchaRequest = ElaborazioneBatchDetail["requests"][number];

export function createBatchCaptchaActions(
  state: BatchDetailState,
  loadBatch: () => Promise<void>,
  activeCaptchaRequest: CaptchaRequest | null,
) {
  const {
    setError,
    setCaptchaBusy,
  } = state;

  async function runCaptchaAction(
    action: (token: string, requestId: string) => Promise<unknown>,
    fallback: string,
  ): Promise<void> {
    const token = getStoredAccessToken();
    if (!token || !activeCaptchaRequest) return;

    setCaptchaBusy(true);
    try {
      await action(token, activeCaptchaRequest.id);
      await loadBatch();
    } catch (requestError) {
      setError(errorMessageOr(requestError, fallback));
    } finally {
      setCaptchaBusy(false);
    }
  }

  function handleSolveCaptcha(value: string): Promise<void> {
    return runCaptchaAction((token, requestId) => solveElaborazioneCaptcha(token, requestId, value), "Errore invio CAPTCHA");
  }

  function handleSkipCaptcha(): Promise<void> {
    return runCaptchaAction(skipElaborazioneCaptcha, "Errore skip CAPTCHA");
  }

  return {
    handleSolveCaptcha,
    handleSkipCaptcha,
  };
}

export function createBatchActions(state: BatchDetailState, loadBatch: () => Promise<void>) {
  const {
    batch,
    setError,
    setDownloadBusy,
    setCancelBusy,
    setRetryBusy,
    setStartBusy,
  } = state;

  async function handleDownloadBatch(): Promise<void> {
    const token = getStoredAccessToken();
    if (!token || !batch) return;

    setDownloadBusy(true);
    try {
      const blob = await downloadElaborazioneBatchZipBlob(token, batch.id);
      const url = URL.createObjectURL(blob);
      const anchor = window.document.createElement("a");
      anchor.href = url;
      anchor.download = `${(batch.name ?? batch.id).replaceAll("/", "-")}.zip`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setError(null);
    } catch (downloadError) {
      setError(errorMessageOr(downloadError, "Errore download ZIP batch"));
    } finally {
      setDownloadBusy(false);
    }
  }

  async function runBatchAction(
    setBusy: (busy: boolean) => void,
    action: (token: string, batchId: string) => Promise<unknown>,
    fallback: string,
  ): Promise<void> {
    const token = getStoredAccessToken();
    if (!token || !batch) return;

    setBusy(true);
    try {
      await action(token, batch.id);
      await loadBatch();
      setError(null);
    } catch (actionError) {
      setError(errorMessageOr(actionError, fallback));
    } finally {
      setBusy(false);
    }
  }

  function handleCancelBatch(): Promise<void> {
    return runBatchAction(setCancelBusy, cancelElaborazioneBatch, "Errore annullamento batch");
  }

  function handleRetryFailedBatch(): Promise<void> {
    return runBatchAction(setRetryBusy, retryFailedElaborazioneBatch, "Errore retry batch");
  }

  function handleStartBatch(): Promise<void> {
    return runBatchAction(setStartBusy, startElaborazioneBatch, "Errore avvio batch");
  }

  return {
    handleDownloadBatch,
    handleCancelBatch,
    handleRetryFailedBatch,
    handleStartBatch,
  };
}
