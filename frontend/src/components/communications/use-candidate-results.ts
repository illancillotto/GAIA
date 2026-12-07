"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { communications } from "@/lib/communications-api";
import type { Candidate } from "@/types/communications";

const STEP = 25;
const MAX_PAGE_SIZE = 100;

type Page = { items: Candidate[]; total: number };
type Steps = Page & { steps: number };
type Results = Steps & { query: string };
type FetchPage = (page: number, size: number) => Promise<Page>;

/** Accumulates candidates in steps; a refresh reloads every step already on screen. */
export function useCandidateResults(token: string, query: string) {
  const loaded = useRef<Results>({ items: [], total: 0, query: "", steps: 0 });
  const [data, setData] = useState(loaded.current);
  const [request, setRequest] = useState({ more: false });
  const [loading, setLoading] = useState<"" | "list" | "more">("list");
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const current = loaded.current.query === query ? loaded.current : null;
    const fetchPage: FetchPage = async (page, size) => {
      signal.throwIfAborted();
      return communications<Page>(token, `/ruolo/candidates?page=${page}&page_size=${size}&${query}`, undefined, undefined, signal);
    };
    setLoading(current && request.more ? "more" : "list"); setError("");
    const result = current && request.more ? append(fetchPage, current) : loadSteps(fetchPage, current?.steps ?? 1);
    result.then(page => {
      if (signal.aborted) return;
      loaded.current = { ...page, query };
      setData(loaded.current); setLoading("");
    }).catch((failure: Error) => {
      if (!signal.aborted) { setError(failure.message); setLoading(""); }
    });
    return () => controller.abort();
  }, [token, query, request]);
  const refresh = useCallback(() => setRequest({ more: false }), []);
  const loadMore = useCallback(() => setRequest({ more: true }), []);
  return { data, loading, error, refresh, loadMore, hasMore: data.steps * STEP < data.total };
}

async function append(fetchPage: FetchPage, current: Results): Promise<Steps> {
  const next = await fetchPage(current.steps + 1, STEP);
  const known = new Set(current.items.map(item => item.id));
  // Rows entering or leaving the filter shift server offsets: appending would skip or repeat notices.
  if (next.total !== current.total || next.items.some(item => known.has(item.id))) return loadSteps(fetchPage, current.steps + 1);
  return { total: next.total, steps: current.steps + 1, items: [...current.items, ...next.items] };
}

async function loadSteps(fetchPage: FetchPage, steps: number): Promise<Steps> {
  const wanted = steps * STEP;
  const size = Math.min(wanted, MAX_PAGE_SIZE);
  const { items, total } = await fetchPage(1, size);
  const unique = new Map(items.map(item => [item.id, item]));
  for (let page = 2; (page - 1) * size < Math.min(wanted, total); page++) {
    for (const item of (await fetchPage(page, size)).items) unique.set(item.id, item);
  }
  return { total, steps: Math.min(steps, Math.max(1, Math.ceil(total / STEP))), items: Array.from(unique.values()).slice(0, wanted) };
}
