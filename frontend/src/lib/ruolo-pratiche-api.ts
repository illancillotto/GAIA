import { request, requestBlob } from "@/lib/api";
import type { TipoDocumento } from "@/types/ruolo-pratiche";

const BASE = "/ruolo/pratiche";

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

export function readPratiche<T>(token: string, path: string): Promise<T> {
  return request<T>(`${BASE}${path}`, { headers: auth(token) });
}

export function sendPratiche<T>(token: string, method: "POST" | "PUT", path: string, body: unknown): Promise<T> {
  return request<T>(`${BASE}${path}`, { method, headers: auth(token), body: JSON.stringify(body) });
}

/** Downloads a printed document: the token stays in the request, never in the address. */
export async function downloadDocumento(token: string, praticaId: string, tipo: TipoDocumento, filename: string): Promise<void> {
  const blob = await requestBlob(`${BASE}/${praticaId}/documenti/${tipo}`, { headers: auth(token) });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
