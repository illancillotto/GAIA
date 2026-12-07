"use client";

import { useEffect, useRef, type ReactNode } from "react";
import type { useCandidateResults } from "./use-candidate-results";

type List = ReturnType<typeof useCandidateResults>;

export function InfiniteList({ list, busy, children }: { list: List; busy: boolean; children: ReactNode }) {
  const { container, end } = useInfiniteList(list, busy);
  return <>
    <div ref={container} className="max-h-[70vh] overflow-auto rounded-2xl border bg-white">{children}<div ref={end} /></div>
    <InfiniteListProgress list={list} busy={busy} />
  </>;
}

/** Loads the next block near the end of the container and returns to the top when the query changes. */
function useInfiniteList({ data, hasMore, loading, error, loadMore }: List, busy: boolean) {
  const container = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const ready = hasMore && !busy && !loading && !error;
  useEffect(() => { container.current!.scrollTop = 0; }, [data.query]);
  useEffect(() => {
    // Without the browser API the list still grows through its explicit button.
    if (!ready || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) loadMore();
    }, { root: container.current, rootMargin: "0px 0px 300px 0px" });
    observer.observe(end.current!);
    return () => observer.disconnect();
  }, [ready, loadMore]);
  return { container, end };
}

function InfiniteListProgress({ list, busy }: { list: List; busy: boolean }) {
  const { data, hasMore, loading, error, loadMore } = list;
  const label = error ? "Riprova" : "Carica altri";
  return <div className="flex min-h-10 items-center gap-3 text-sm">
    <span aria-live="polite">Mostrati {data.items.length} di {data.total}</span>
    {hasMore && <button type="button" className="btn-secondary" disabled={busy || loading !== ""} onClick={loadMore}>{loading === "more" ? "Caricamento…" : label}</button>}
  </div>;
}
