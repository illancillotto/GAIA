import { request, requestBlob } from "@/lib/api";

const BASE = "/ruolo/crea-avviso";

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

export function readCreaAvviso<T>(token: string, path: string): Promise<T> {
  return request<T>(`${BASE}${path}`, { headers: auth(token) });
}

export function sendCreaAvviso<T>(token: string, method: "POST" | "PUT" | "DELETE", path: string, body?: unknown): Promise<T> {
  return request<T>(`${BASE}${path}`, {
    method,
    headers: auth(token),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

/** Downloads the PDF of a confirmed avviso: the token stays in the request, never in the address. */
export async function downloadCreaAvvisoDocument(token: string, draftId: string, filename: string): Promise<void> {
  const blob = await requestBlob(`${BASE}/bozze/${draftId}/documento`, { headers: auth(token) });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
