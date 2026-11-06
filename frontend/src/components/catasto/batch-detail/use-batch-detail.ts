"use client";

import { useCallback, useEffect, useState } from "react";

import {
  createElaborazioneBatchWebSocket,
  fetchElaborazioneCaptchaImageBlob,
  getElaborazioneBatch,
} from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr } from "@/lib/presentation";
import type { ElaborazioneBatchDetail } from "@/types/api";

export function useBatchDetailState() {
  const [batch, setBatch] = useState<ElaborazioneBatchDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [captchaBusy, setCaptchaBusy] = useState(false);
  const [captchaImageUrl, setCaptchaImageUrl] = useState<string | null>(null);
  const [downloadBusy, setDownloadBusy] = useState(false);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [retryBusy, setRetryBusy] = useState(false);
  const [startBusy, setStartBusy] = useState(false);
  return {
    batch,
    setBatch,
    error,
    setError,
    captchaBusy,
    setCaptchaBusy,
    captchaImageUrl,
    setCaptchaImageUrl,
    downloadBusy,
    setDownloadBusy,
    cancelBusy,
    setCancelBusy,
    retryBusy,
    setRetryBusy,
    startBusy,
    setStartBusy,
  };
}

export type BatchDetailState = ReturnType<typeof useBatchDetailState>;

export function useBatchDetailLoader(state: BatchDetailState, batchId: string) {
  const {
    setBatch,
    setError,
  } = state;

  const loadBatch = useCallback(async (): Promise<void> => {
    const token = getStoredAccessToken();
    if (!token || !batchId) return;

    try {
      const result = await getElaborazioneBatch(token, batchId);
      setBatch(result);
      setError(null);
    } catch (loadError) {
      setError(errorMessageOr(loadError, "Errore caricamento batch"));
    }
  }, [batchId, setBatch, setError]);

  useEffect(() => {
    void loadBatch();
  }, [loadBatch]);

  useEffect(() => {
    const token = getStoredAccessToken();
    if (!token || !batchId) return;

    const socket = createElaborazioneBatchWebSocket(batchId, token);
    if (!socket) return;

    socket.onmessage = () => {
      void loadBatch();
    };

    return () => {
      socket.close();
    };
  }, [batchId, loadBatch]);

  return {
    loadBatch,
  };
}

export function useBatchCaptchaImage(state: BatchDetailState) {
  const {
    batch,
    captchaImageUrl,
    setCaptchaImageUrl,
    setError,
  } = state;

  const activeCaptchaRequest =
    batch?.requests.find((request) => request.status === "awaiting_captcha") ?? null;

  useEffect(() => {
    const token = getStoredAccessToken();
    const requestId = activeCaptchaRequest?.id ?? null;

    if (!token || !requestId) {
      setCaptchaImageUrl((current) => {
        if (current) {
          URL.revokeObjectURL(current);
        }
        return null;
      });
      return;
    }

    const safeToken: string = token;
    const safeRequestId: string = requestId;
    let cancelled = false;

    async function loadCaptchaImage(): Promise<void> {
      try {
        const blob = await fetchElaborazioneCaptchaImageBlob(safeToken, safeRequestId);
        const nextUrl = URL.createObjectURL(blob);

        if (cancelled) {
          URL.revokeObjectURL(nextUrl);
          return;
        }

        setCaptchaImageUrl((current) => {
          if (current) {
            URL.revokeObjectURL(current);
          }
          return nextUrl;
        });
      } catch (loadError) {
        if (!cancelled) {
          setError(errorMessageOr(loadError, "Errore caricamento immagine CAPTCHA"));
          setCaptchaImageUrl((current) => {
            if (current) {
              URL.revokeObjectURL(current);
            }
            return null;
          });
        }
      }
    }

    void loadCaptchaImage();

    return () => {
      cancelled = true;
    };
  }, [activeCaptchaRequest, setCaptchaImageUrl, setError]);

  useEffect(() => {
    return () => {
      if (captchaImageUrl) {
        URL.revokeObjectURL(captchaImageUrl);
      }
    };
  }, [captchaImageUrl]);

  return {
    activeCaptchaRequest,
  };
}
