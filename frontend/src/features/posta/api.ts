"use client";

import { useEffect, useState } from "react";

import { request, requestBlob } from "@/lib/api/core";
import { getStoredAccessToken } from "@/lib/auth";

function authorization(): Record<string, string> {
  return { Authorization: `Bearer ${getStoredAccessToken()}` };
}

export function readPosta<T>(path: string): Promise<T> {
  return request<T>(`/posta${path}`, { headers: authorization() });
}

export function sendPosta(method: "POST" | "PATCH" | "PUT", path: string, body?: unknown): Promise<void> {
  return request<void>(`/posta${path}`, { method, headers: authorization(), body: body === undefined ? undefined : JSON.stringify(body) });
}

export function readPostaFile(path: string, body?: unknown): Promise<Blob> {
  return requestBlob(`/posta${path}`, body === undefined
    ? { headers: authorization() }
    : { method: "POST", headers: { ...authorization(), "Content-Type": "application/json" }, body: JSON.stringify(body) });
}

export function saveFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "Operazione non riuscita";
}

/** Reads a path again when it or `refresh` changes; an answer that arrives late is ignored. */
export function usePosta<T>(path: string, refresh = 0) {
  const [state, setState] = useState<{ path: string; data: T | null; error: string | null }>({ path, data: null, error: null });
  useEffect(() => {
    let current = true;
    readPosta<T>(path)
      .then((data) => { if (current) setState({ path, data, error: null }); })
      .catch((failure) => { if (current) setState({ path, data: null, error: errorText(failure) }); });
    return () => { current = false; };
  }, [path, refresh]);
  return { data: state.data, error: state.error, loading: state.path !== path || (!state.data && !state.error) };
}

/** One action at a time, with its error kept for the operator. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
}
