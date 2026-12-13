import { request, requestBlob } from "@/lib/api";

const BASE = "/ruolo/scarichi";

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

export function readScarichi<T>(token: string, path: string): Promise<T> {
  return request<T>(`${BASE}${path}`, { headers: auth(token) });
}

export function sendScarichi<T>(token: string, method: "POST" | "PUT" | "PATCH" | "DELETE", path: string, body: unknown = {}): Promise<T> {
  return request<T>(`${BASE}${path}`, { method, headers: auth(token), body: JSON.stringify(body) });
}

/** Multipart POST: every part keeps the name the backend expects (`file`, `files`, `sha256`...). */
export function uploadScarichiForm<T>(token: string, path: string, parts: Record<string, string | Blob>): Promise<T> {
  const body = new FormData();
  for (const [name, value] of Object.entries(parts)) body.append(name, value);
  return request<T>(`${BASE}${path}`, { method: "POST", headers: auth(token), body });
}

export function uploadScarichi<T>(token: string, path: string, file: File, fields: Record<string, string> = {}): Promise<T> {
  return uploadScarichiForm<T>(token, path, { file, ...fields });
}

export async function downloadScarichi(token: string, path: string, filename: string, ids?: string[]): Promise<void> {
  const blob = await requestBlob(`${BASE}${path}`, ids
    ? { method: "POST", headers: { ...auth(token), "Content-Type": "application/json" }, body: JSON.stringify({ ids }) }
    : { headers: auth(token) });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

/** The bytes of a PDF to show inside the page; the caller owns the object URL. */
export function readScarichiPdf(token: string, path: string): Promise<Blob> {
  return requestBlob(`${BASE}${path}`, { headers: auth(token) });
}

/** Opens a PDF in a new tab: the token stays in the request, never in the address. */
export async function previewScarichi(token: string, path: string): Promise<void> {
  const url = URL.createObjectURL(await readScarichiPdf(token, path));
  window.open(url, "_blank", "noopener");
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Opens in a new tab a PDF drawn from the posted data (an unsaved text preview). */
export async function previewScarichiBody(token: string, path: string, body: unknown): Promise<void> {
  const blob = await requestBlob(`${BASE}${path}`, { method: "POST", headers: { ...auth(token), "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const url = URL.createObjectURL(blob);
  window.open(url, "_blank", "noopener");
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
