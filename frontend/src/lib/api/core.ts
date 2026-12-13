import { clearStoredAccessToken } from "@/lib/auth";

const DEFAULT_API_BASE_URL = "/api";
const SERVER_UNAVAILABLE_STATUSES = new Set([502, 503, 504]);
export const SESSION_EXPIRED_MESSAGE = "Sessione scaduta o non valida. Effettua di nuovo l'accesso.";
export const SERVER_UNAVAILABLE_MESSAGE =
  "Il server GAIA non risponde in questo momento. Riprova tra qualche minuto; se il problema persiste avvisa il CED.";
export const NETWORK_ERROR_MESSAGE = "Impossibile contattare il server GAIA. Verifica la connessione e riprova.";
export const SESSION_BOOTSTRAP_TIMEOUT_MS = 8_000;
export const SESSION_BOOTSTRAP_TIMEOUT_MESSAGE =
  "Timeout durante la verifica della sessione. Ricarica la pagina o ripeti il login.";
export class ApiError extends Error {
  status?: number;
  detailData: unknown;

  constructor(message: string, detailData?: unknown, status?: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.detailData = detailData;
  }
}

type ApiRequestInit = RequestInit & {
  timeoutMs?: number;
};

type RequestCancellation = {
  signal?: AbortSignal;
  timedOut: () => boolean;
  cleanup: () => void;
};

export function isAuthError(error: unknown): error is ApiError {
  return error instanceof ApiError && (error.status === 401 || error.status === 403);
}

function setupRequestCancellation(timeoutMs: number | undefined, signal?: AbortSignal): RequestCancellation {
  const controller = timeoutMs ? new AbortController() : null;
  let timedOut = false;
  let timeoutId: ReturnType<typeof setTimeout> | null = null;

  if (controller && signal) {
    if (signal.aborted) {
      controller.abort(signal.reason);
    } else {
      signal.addEventListener("abort", () => controller.abort(signal.reason), { once: true });
    }
  }

  if (controller) {
    timeoutId = setTimeout(() => {
      timedOut = true;
      controller.abort(new Error(SESSION_BOOTSTRAP_TIMEOUT_MESSAGE));
    }, timeoutMs);
  }

  return {
    signal: controller?.signal ?? signal,
    timedOut: () => timedOut,
    cleanup: () => {
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
    },
  };
}

export function getApiBaseUrl(): string {
  const raw = process.env.NEXT_PUBLIC_API_BASE_URL ?? DEFAULT_API_BASE_URL;
  const value = raw.replace(/\/+$/, "");

  // Always keep a non-empty base URL.
  if (!value) {
    return DEFAULT_API_BASE_URL;
  }

  // In browser we require a relative base (e.g. "/api") so nginx can proxy correctly.
  // If a previous build/runtime leaks an absolute URL (e.g. "http://localhost"),
  // fall back to the safe default.
  if (typeof window !== "undefined" && !value.startsWith("/")) {
    return DEFAULT_API_BASE_URL;
  }

  return value;
}

export async function readResponseError(response: Response): Promise<ApiError> {
  let detail = "Request failed";
  let detailData: unknown;

  try {
    const payload = (await response.json()) as { detail?: unknown };
    detailData = payload.detail;

    if (payload.detail != null) {
      detail = formatResponseErrorDetail(payload.detail);
    }
  } catch {
    detail = describeUnreadableErrorResponse(response, detail);
  }

  return new ApiError(detail, detailData, response.status);
}

/** Message for an error response without a JSON body (e.g. an nginx 502 page). */
function describeUnreadableErrorResponse(response: Response, fallback: string): string {
  if (SERVER_UNAVAILABLE_STATUSES.has(response.status)) {
    return `${SERVER_UNAVAILABLE_MESSAGE} (HTTP ${response.status})`;
  }
  return response.statusText || fallback;
}

/** Maps a rejected fetch to the error shown by the UI. */
function describeFetchFailure(error: unknown, timedOut: boolean): unknown {
  if (timedOut) {
    return new ApiError(SESSION_BOOTSTRAP_TIMEOUT_MESSAGE);
  }
  return error instanceof TypeError ? new ApiError(NETWORK_ERROR_MESSAGE) : error;
}

export function redirectToLoginAfterExpiredSession(): void {
  if (typeof window === "undefined") {
    return;
  }
  clearStoredAccessToken();
  const { pathname, search } = window.location;
  if (pathname.startsWith("/login")) {
    return;
  }
  const next = encodeURIComponent(`${pathname}${search}`);
  window.location.assign(`/login?reason=session_expired&next=${next}`);
}

/**
 * A 401 on a request that carried the GAIA bearer token means the session is no longer
 * valid: send the user back to login. Requests without a bearer (login itself) keep the
 * backend message.
 */
function ensureActiveSession(response: Response, headers: HeadersInit | undefined): Response {
  if (response.status === 401 && new Headers(headers).get("Authorization")?.startsWith("Bearer ")) {
    redirectToLoginAfterExpiredSession();
    throw new ApiError(SESSION_EXPIRED_MESSAGE, undefined, 401);
  }
  return response;
}

async function readResponseData<T>(response: Response): Promise<T> {
  if (!response.ok) {
    throw await readResponseError(response);
  }

  if ([204, 205].includes(response.status)) {
    return undefined as T;
  }

  const contentLength = response.headers.get("content-length");
  if (contentLength === "0") {
    return undefined as T;
  }

  const contentType = response.headers.get("content-type");
  if (!contentType) {
    const text = await response.text();
    if (!text) {
      return undefined as T;
    }
    return JSON.parse(text) as T;
  }

  return (await response.json()) as T;
}

export async function request<T>(path: string, init?: ApiRequestInit): Promise<T> {
  const isFormData = typeof FormData !== "undefined" && init?.body instanceof FormData;
  const { timeoutMs, signal, ...fetchInit } = init ?? {};
  const cancellation = setupRequestCancellation(timeoutMs, signal ?? undefined);

  let response: Response;

  try {
    response = await fetch(`${getApiBaseUrl()}${path}`, {
      ...fetchInit,
      headers: {
        ...(isFormData ? {} : { "Content-Type": "application/json" }),
        ...(fetchInit.headers ?? {}),
      },
      cache: "no-store",
      signal: cancellation.signal,
    });
  } catch (error) {
    throw describeFetchFailure(error, cancellation.timedOut());
  } finally {
    cancellation.cleanup();
  }

  return readResponseData<T>(ensureActiveSession(response, fetchInit.headers));
}

export async function requestBlob(path: string, init?: RequestInit): Promise<Blob> {
  const response = await fetch(`${getApiBaseUrl()}${path}`, {
    ...init,
    cache: "no-store",
  });

  if (!response.ok) {
    let detail = "Request failed";

    try {
      const payload = (await response.json()) as { detail?: unknown };
      if (typeof payload.detail === "string") {
        detail = payload.detail;
      }
    } catch {
      detail = response.statusText || detail;
    }

    throw new ApiError(detail, undefined, response.status);
  }

  return response.blob();
}

function formatResponseErrorDetail(detail: unknown): string {
  if (typeof detail === "string") {
    return detail;
  }
  if (
    detail !== null &&
    typeof detail === "object" &&
    "message" in detail &&
    typeof detail.message === "string"
  ) {
    return detail.message;
  }
  return JSON.stringify(detail);
}

export async function requestFormDataWithUploadProgress<T>(
  path: string,
  formData: FormData,
  token: string,
  onProgress?: (percent: number) => void,
): Promise<T> {
  return await new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${getApiBaseUrl()}${path}`);
    xhr.responseType = "json";
    xhr.setRequestHeader("Authorization", `Bearer ${token}`);

    xhr.upload.addEventListener("progress", (event) => {
      if (!event.lengthComputable) {
        return;
      }
      const percent = Math.min(100, Math.max(0, Math.round((event.loaded / event.total) * 100)));
      onProgress?.(percent);
    });

    xhr.addEventListener("load", () => {
      const responseData = xhr.response;
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100);
        resolve(responseData as T);
        return;
      }

      const payload = typeof responseData === "object" && responseData !== null ? (responseData as { detail?: unknown }) : undefined;
      let detail = "Request failed";
      const detailData: unknown = payload?.detail;

      if (detailData != null) {
        detail = formatResponseErrorDetail(detailData);
      } else if (xhr.statusText) {
        detail = xhr.statusText;
      }

      reject(new ApiError(detail, detailData, xhr.status));
    });

    xhr.addEventListener("error", () => {
      reject(new ApiError("Errore di rete durante upload CSV"));
    });

    xhr.send(formData);
  });
}

export function createQueryString(params: Record<string, string | undefined>): string {
  const searchParams = new URLSearchParams();

  Object.entries(params).forEach(([key, value]) => {
    if (value && value.trim().length > 0) {
      searchParams.set(key, value.trim());
    }
  });

  const query = searchParams.toString();
  return query ? `?${query}` : "";
}

export function getWebSocketBaseUrl(): string {
  const apiBaseUrl = getApiBaseUrl();

  if (apiBaseUrl.startsWith("https://")) {
    return apiBaseUrl.replace("https://", "wss://");
  }

  if (apiBaseUrl.startsWith("http://")) {
    return apiBaseUrl.replace("http://", "ws://");
  }

  if (typeof window === "undefined") {
    return apiBaseUrl;
  }

  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}${apiBaseUrl}`;
}
