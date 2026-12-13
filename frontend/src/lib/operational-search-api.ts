import { request } from "@/lib/api";
import type { OperationalSearchResponse } from "@/types/api";

type SearchOptions = { limit?: number; suggestions?: boolean; signal?: AbortSignal };

function encodeSearchParams(
  query: string,
  params: SearchOptions,
): URLSearchParams {
  const searchParams = new URLSearchParams({ q: query });
  if (params.limit != null) {
    searchParams.set("limit", String(params.limit));
  }
  if (params.suggestions) {
    searchParams.set("suggestions", "true");
  }
  return searchParams;
}

export function searchOperational(token: string, query: string, params: SearchOptions = {}) {
  const searchParams = encodeSearchParams(query, params);
  return request<OperationalSearchResponse>(`/search?${searchParams.toString()}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: params.signal,
  });
}
