"use client";

import { useEffect, useState } from "react";

import { EmptyState } from "@/components/ui/empty-state";
import { MailIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import { readPostaFile, saveFile, useAction, usePosta } from "./api";
import { MessageRows } from "./MessageRows";
import { MessageView } from "./MessageView";
import { activeFilters, count, EMPTY_FILTERS, searchPath } from "./presentation";
import { SearchBar } from "./SearchBar";
import type { Filters, Mailbox, MessageList } from "./types";

/** The filters a moment after the last key, so that typing does not ask the server at every letter. */
function useSettled(filters: Filters): Filters {
  const [settled, setSettled] = useState(filters);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(filters), 350);
    return () => clearTimeout(timer);
  }, [filters]);
  return settled;
}

function Pages({ list, onPage }: { list: MessageList; onPage: (page: number) => void }) {
  const last = Math.ceil(list.total / list.page_size);
  if (last <= 1) return null;
  return <nav aria-label="Pagine" className="flex items-center justify-between gap-3 border-t border-gray-100 px-4 py-3 text-sm">
    <button type="button" className="btn-secondary" disabled={list.page <= 1} onClick={() => onPage(list.page - 1)}>Precedenti</button>
    <span>Pagina {list.page} di {last}</span>
    <button type="button" className="btn-secondary" disabled={list.page >= last} onClick={() => onPage(list.page + 1)}>Successivi</button>
  </nav>;
}

type ResultsProps = { filters: Filters; mailboxNames: Map<string, string>; openId: string | null; refresh: number; onOpen: (id: string) => void };

function Results({ filters, mailboxNames, openId, refresh, onOpen }: ResultsProps) {
  const [page, setPage] = useState(1);
  const [chosen, setChosen] = useState(new Set<string>());
  const { data, error, loading } = usePosta<MessageList>(searchPath(filters, page), refresh);
  const { busy, error: exportError, run } = useAction();
  const choose = (id: string) => setChosen((current) => {
    const next = new Set(current);
    if (!next.delete(id)) next.add(id);
    return next;
  });
  const exportZip = () => run(async () => {
    saveFile(await readPostaFile("/esporta", { ...activeFilters(filters), ids: [...chosen] }), "posta-gaia.zip");
  });
  if (error) return <p role="alert" className="p-4 text-sm text-red-700">{error}</p>;
  if (!data) return <p role="status" className="p-4 text-sm text-gray-500">Ricerca in corso…</p>;
  if (data.total === 0) return <EmptyState icon={MailIcon} title="Nessun messaggio trovato" description="Prova con meno parole, oppure togli qualche filtro." />;
  return <div aria-busy={loading} className={cn(loading && "opacity-60")}>
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-4 py-3">
      <p role="status" className="text-sm text-gray-600">{count(data.total, "messaggio", "messaggi")}</p>
      <button type="button" className="btn-secondary" disabled={busy} onClick={exportZip}>
        {busy ? "Preparazione dello ZIP…" : chosen.size > 0 ? `Esporta ${count(chosen.size, "selezionato", "selezionati")}` : "Esporta i risultati"}
      </button>
      {exportError && <p role="alert" className="w-full text-sm text-red-700">{exportError}</p>}
    </div>
    <MessageRows items={data.items} mailboxNames={mailboxNames} openId={openId} chosen={chosen} onOpen={onOpen} onChoose={choose} />
    <Pages list={data} onPage={setPage} />
  </div>;
}

export function PostaSearch({ isSuperAdmin }: { isSuperAdmin: boolean }) {
  const { data: mailboxes, error } = usePosta<Mailbox[]>("/caselle");
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [openId, setOpenId] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  const settled = useSettled(filters);
  if (error) return <p role="alert" className="panel-card text-sm text-red-700">{error}</p>;
  if (!mailboxes) return <p role="status" className="text-sm text-gray-500">Caricamento delle caselle…</p>;
  if (mailboxes.length === 0) {
    return <EmptyState icon={MailIcon} title="Nessuna casella disponibile"
      description={isSuperAdmin ? "Aggiungi la prima casella da «Caselle e accessi», nel menu a sinistra." : "Chiedi a un super amministratore di assegnarti una casella."} />;
  }
  const changed = () => {
    setOpenId(null);
    setRefresh((value) => value + 1);
  };
  return <div className="page-stack">
    <div className={cn(openId && "hidden lg:block")}>
      <SearchBar filters={filters} mailboxes={mailboxes} onChange={(change) => setFilters((current) => ({ ...current, ...change }))} />
    </div>
    <div className={cn("grid items-start gap-4", openId && "lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]")}>
      <section aria-label="Risultati" className={cn("min-w-0 overflow-hidden rounded-xl border border-gray-100 bg-white", openId && "hidden lg:block")}>
        <Results key={JSON.stringify(settled)} filters={settled} mailboxNames={new Map(mailboxes.map((box) => [box.id, box.name]))} openId={openId} refresh={refresh} onOpen={setOpenId} />
      </section>
      {openId && <MessageView id={openId} isSuperAdmin={isSuperAdmin} onOpen={setOpenId} onClose={() => setOpenId(null)} onChanged={changed} />}
    </div>
  </div>;
}
