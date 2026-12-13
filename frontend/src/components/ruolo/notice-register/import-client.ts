import { request, requestBlob } from "@/lib/api/core";

export type ImportBatch = {
  id: string; filename: string; source: string; status: string; digest: string;
  parser_version: string; actor_id: number; confirmed_by: number | null;
  created_at: string; confirmed_at: string | null; reason: string | null;
  summary: { rows: number; ignored_non_operational: number; outcomes: Record<string, number>; ignored_reasons?: Record<string, number>; anomalies?: Record<string, number> };
};
export type ImportRow = {
  id: string; row_number: number; source_key: string; fingerprint: string;
  document_id: string | null; outcome: string; anomalies: string[];
  resolution: null | { decision: string; actor_id: number; reason: string; decided_at: string; document_version: number | null; document_id: string | null; evidence_id: string | null };
  payload: { document_number: string; tax_code: string | null; positions: unknown[]; original: unknown; dates?: Record<string, string | null>; name?: string | null; act_number?: string | null; file?: { name: string }; suggestions?: { act_number: string; name: string; tracking_code: string | null }[] };
};
const ORIGINALS: Record<string, string> = { poste_db: "poste-snapshot.json", atti_2023: "atti-2023-originale.csv", atti_2023_invii: "distinte-atti-2023.xlsx", atti_2023_file: "pdf-e-cartoline-nas.json" };
export const FILES_SOURCE = "atti_2023_file";
export const EVENT_SOURCES = ["atti_2023_invii", FILES_SOURCE];
const REGISTER = "/ruolo/tributi/registro-avvisi";
const BASE = `${REGISTER}/importazioni`;

export function loadRegisterPdf(token: string, path: string): Promise<Blob> {
  return requestBlob(`${REGISTER}${path}`, { headers: { Authorization: `Bearer ${token}` } });
}

export function submitImport(token: string, path: string, body: FormData | Record<string, unknown>) {
  return request<ImportBatch>(`${BASE}${path}`, {
    method: "POST", headers: { Authorization: `Bearer ${token}` },
    body: body instanceof FormData ? body : JSON.stringify(body),
  });
}

export async function downloadImport(token: string, batch: ImportBatch) {
  const blob = await requestBlob(`${BASE}/${batch.id}/originale`, { headers: { Authorization: `Bearer ${token}` } });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = ORIGINALS[batch.source] ?? "avvisi-originale.xlsx";
  link.click();
  URL.revokeObjectURL(url);
}
