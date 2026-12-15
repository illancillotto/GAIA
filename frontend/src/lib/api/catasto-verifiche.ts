import { ApiError, createQueryString, request } from "@/lib/api";
import type {
  VerificaDettaglio,
  VerificaElenco,
  VerificaFiltri,
  VerificaLayerData,
  VerificaOperatore,
  VerificaRiepilogo,
  VerificaSalvataggio,
  VerificaStato,
} from "@/types/verifiche";

const BASE = "/catasto/verifiche";

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

export function verificaQuery(filtri: VerificaFiltri, extra: Record<string, string | undefined> = {}): string {
  return createQueryString({
    distretto: filtri.distretto,
    comune: filtri.comune,
    foglio: filtri.foglio,
    particella: filtri.particella,
    anno: String(filtri.anno),
    stato: filtri.stato || undefined,
    assegnataria_id: filtri.assegnataria_id || undefined,
    accorpamenti: filtri.accorpamenti ? "true" : undefined,
    ...extra,
  });
}

export function getVerificheRiepilogo(token: string, filtri: VerificaFiltri): Promise<VerificaRiepilogo> {
  return request<VerificaRiepilogo>(`${BASE}/riepilogo${verificaQuery(filtri)}`, { headers: auth(token) });
}

export function getVerificheElenco(token: string, filtri: VerificaFiltri, page: number): Promise<VerificaElenco> {
  return request<VerificaElenco>(`${BASE}${verificaQuery(filtri, { page: String(page), page_size: "25" })}`, {
    headers: auth(token),
  });
}

export function getVerificheLayer(
  token: string,
  filtri: VerificaFiltri,
  bbox: string | null,
  signal?: AbortSignal,
): Promise<VerificaLayerData> {
  return request<VerificaLayerData>(`${BASE}/layer${verificaQuery(filtri, { bbox: bbox ?? undefined })}`, {
    headers: auth(token),
    signal,
  });
}

export function getVerificheOperatori(token: string): Promise<VerificaOperatore[]> {
  return request<VerificaOperatore[]>(`${BASE}/operatori`, { headers: auth(token) });
}

export function getVerificaDettaglio(token: string, particellaId: string, anno: number): Promise<VerificaDettaglio> {
  return request<VerificaDettaglio>(`${BASE}/particelle/${particellaId}${createQueryString({ anno: String(anno) })}`, {
    headers: auth(token),
  });
}

export function saveVerifica(token: string, particellaId: string, body: VerificaSalvataggio): Promise<VerificaStato> {
  return request<VerificaStato>(`${BASE}/particelle/${particellaId}`, {
    method: "PUT",
    headers: auth(token),
    body: JSON.stringify(body),
  });
}

/** La verifica salvata da un altro operatore, quando il salvataggio è stato respinto per conflitto. */
export function conflictingVerifica(error: unknown): VerificaStato | null | undefined {
  if (!(error instanceof ApiError) || error.status !== 409) return undefined;
  return (error.detailData as { verifica?: VerificaStato | null } | undefined)?.verifica ?? null;
}
