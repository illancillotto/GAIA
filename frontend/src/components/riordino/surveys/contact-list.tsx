"use client";

import { useState, type ReactNode } from "react";

import { Pagination } from "@/components/table/pagination";
import { useDebounced } from "@/components/ruolo/crea-avviso/shared";
import { Badge } from "@/components/ui/badge";
import type { SurveyContactFilter, SurveyContactPage, SurveyContactRow, SurveyDeclarationStatus } from "@/types/riordino-survey";
import { ErrorNote, useSurveyResource } from "./shared";

const PAGE_SIZE = 50;
const SEARCH_DELAY_MS = 300;

export const FILTERS: readonly (readonly [SurveyContactFilter, string])[] = [
  ["all", "Tutte"],
  ["letter_area", "Nei fogli della lettera"],
  ["selected", "Da convocare"],
  ["incomplete", "Dati incompleti"],
  ["deceased", "Deceduti"],
  ["no_declaration", "Senza dichiarazione"],
];

const DECLARATION: Record<SurveyDeclarationStatus, { label: string; variant: "neutral" | "info" | "success" }> = {
  none: { label: "Dichiarazione da fare", variant: "neutral" },
  draft: { label: "Dichiarazione compilata", variant: "info" },
  signed: { label: "Dichiarazione firmata", variant: "success" },
};

/** One page of people, searched and filtered by the server. */
export function useContacts(token: string, surveyId: string, revision: number) {
  const [view, setView] = useState({ q: "", filter: "all" as SurveyContactFilter, page: 1 });
  const q = useDebounced(view.q.trim(), SEARCH_DELAY_MS);
  const query = new URLSearchParams({ filter: view.filter, page: String(view.page), page_size: String(PAGE_SIZE) });
  if (q) query.set("q", q);
  const { data, error } = useSurveyResource<SurveyContactPage>(token, `/${surveyId}/contacts?${query}`, revision);
  return {
    ...view, data, error,
    search: (text: string) => setView((current) => ({ ...current, q: text, page: 1 })),
    setFilter: (filter: SurveyContactFilter) => setView((current) => ({ ...current, filter, page: 1 })),
    setPage: (page: number) => setView((current) => ({ ...current, page })),
  };
}

export type ContactsView = ReturnType<typeof useContacts>;

export function ContactSearch({ view, filters }: { view: ContactsView; filters: typeof FILTERS }) {
  return (
    <div className="grid gap-3 md:grid-cols-[1fr,16rem]">
      <input type="search" aria-label="Cerca persona" placeholder="Nome, codice fiscale o comune" className="form-control" value={view.q} onChange={(event) => view.search(event.target.value)} />
      <select aria-label="Mostra" className="form-control" value={view.filter} onChange={(event) => view.setFilter(event.target.value as SurveyContactFilter)}>
        {filters.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
    </div>
  );
}

function letterBadge(status: string | null): ReactNode {
  if (status === null) return null;
  return status === "sent" ? <Badge variant="success">Lettera spedita</Badge> : <Badge variant="info">Lettera in preparazione</Badge>;
}

export function DeclarationBadge({ status }: { status: SurveyDeclarationStatus }) {
  return <Badge variant={DECLARATION[status].variant}>{DECLARATION[status].label}</Badge>;
}

export function ContactBadges({ contact }: { contact: SurveyContactRow }) {
  return (
    <span className="flex flex-wrap gap-1">
      {contact.deceased ? <Badge variant="danger">Deceduto</Badge> : null}
      {contact.address_complete ? null : <Badge variant="warning">Indirizzo incompleto</Badge>}
      {letterBadge(contact.letter_status)}
      {contact.declaration_status === "none" ? null : <DeclarationBadge status={contact.declaration_status} />}
    </span>
  );
}

export function addressLine({ address, cap, city, province }: SurveyContactRow): string {
  const place = [cap, city, province ? `(${province})` : null].filter(Boolean).join(" ");
  return [address, place].filter(Boolean).join(", ") || "—";
}

type TableProps = { view: ContactsView; head: string[]; row: (contact: SurveyContactRow) => ReactNode };

/** Loading, error, empty and paging are the same wherever people are listed. */
export function ContactTable({ view, head, row }: TableProps) {
  const { data, error, page, setPage } = view;
  if (!data) return error ? <ErrorNote error={error} /> : <p role="status" className="text-sm text-gray-500">Caricamento persone...</p>;
  const pageCount = Math.ceil(data.total / PAGE_SIZE);
  return (
    <div className="space-y-3">
      <ErrorNote error={error} />
      {data.items.length === 0 ? <p className="text-sm text-gray-500">Nessuna persona trovata.</p> : (
        <div className="overflow-x-auto">
          <table aria-label="Persone" className="data-table">
            <thead><tr>{head.map((label) => <th key={label} scope="col">{label}</th>)}</tr></thead>
            <tbody>{data.items.map(row)}</tbody>
          </table>
        </div>
      )}
      <Pagination pageIndex={page - 1} pageCount={pageCount} canPreviousPage={page > 1} canNextPage={page < pageCount} onPreviousPage={() => setPage(page - 1)} onNextPage={() => setPage(page + 1)} />
    </div>
  );
}
