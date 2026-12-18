import { request, requestBlob } from "@/lib/api";

const BASE = "/api/riordino/surveys";

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

export function readSurvey<T>(token: string, path: string): Promise<T> {
  return request<T>(`${BASE}${path}`, { headers: auth(token) });
}

export function sendSurvey<T>(token: string, method: "POST" | "PUT" | "PATCH", path: string, body: unknown = {}): Promise<T> {
  return request<T>(`${BASE}${path}`, { method, headers: auth(token), body: JSON.stringify(body) });
}

export function uploadSurveyFile<T>(token: string, path: string, file: File): Promise<T> {
  const body = new FormData();
  body.append("file", file);
  return request<T>(`${BASE}${path}`, { method: "POST", headers: auth(token), body });
}

export function readSurveyFile(token: string, path: string): Promise<Blob> {
  return requestBlob(`${BASE}${path}`, { headers: auth(token) });
}

function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function downloadSurveyFile(token: string, path: string, filename: string): Promise<void> {
  saveBlob(await readSurveyFile(token, path), filename);
}

/**
 * Shows a PDF in a new tab. The tab opens on the click, before the file is ready: browsers
 * refuse one opened later. When they refuse it anyway the PDF is downloaded instead.
 */
export async function openSurveyPdf(load: () => Promise<Blob>, filename: string): Promise<void> {
  const tab = window.open("", "_blank");
  try {
    const blob = await load();
    if (!tab) {
      saveBlob(blob, filename);
      return;
    }
    const url = URL.createObjectURL(blob);
    tab.opener = null;
    tab.location.href = url;
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (error) {
    tab?.close();
    throw error;
  }
}
