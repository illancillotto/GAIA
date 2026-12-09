import { request, requestBlob } from "@/lib/api";

const BASE = "/ruolo/scarichi";

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

export function readScarichi<T>(token: string, path: string): Promise<T> {
  return request<T>(`${BASE}${path}`, { headers: auth(token) });
}

export function sendScarichi<T>(token: string, method: "POST" | "PUT" | "PATCH", path: string, body: unknown = {}): Promise<T> {
  return request<T>(`${BASE}${path}`, { method, headers: auth(token), body: JSON.stringify(body) });
}

export function uploadScarichi<T>(token: string, path: string, file: File, fields: Record<string, string> = {}): Promise<T> {
  const body = new FormData();
  body.append("file", file);
  for (const [name, value] of Object.entries(fields)) body.append(name, value);
  return request<T>(`${BASE}${path}`, { method: "POST", headers: auth(token), body });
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
