"use client";

import { useState, type FormEvent } from "react";
import { UtenzeCreateSubjectTrigger } from "@/components/utenze/utenze-create-subject-trigger";
import { getUtenzeSubjects } from "@/lib/api";
import type { UtenzeSubjectListItem } from "@/types/api";
import { NOTICE_FIELD, NoticeError } from "./notice-edit-ui";

export type NoticeRecipient = Pick<UtenzeSubjectListItem, "id" | "display_name" | "codice_fiscale" | "partita_iva">;

export function NoticeRecipientPicker({ token, onSelect, selectedIds = [] }: {
  token: string;
  onSelect: (value: NoticeRecipient) => void;
  selectedIds?: readonly string[];
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<NoticeRecipient[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const search = query.trim();
    if (search.length < 3) return;
    setBusy(true);
    setError("");
    try {
      const response = await getUtenzeSubjects(token, { search, status: "active", pageSize: 20 });
      setResults(response.items);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Ricerca in Utenze non riuscita.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="grid gap-3">
    <form onSubmit={search} className="grid items-end gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
      <label className="grid gap-1.5 text-sm font-medium">Cerca il destinatario in Utenze
        <input className={NOTICE_FIELD} name="subject" placeholder="Nome, cognome o CF/P.IVA" required minLength={3} value={query} onChange={(event) => setQuery(event.target.value)} />
      </label>
      <button className="btn-secondary" disabled={busy}>Cerca</button>
    </form>
    {error && <NoticeError>{error}</NoticeError>}
    {!busy && !error && results && <RecipientResults results={results} selectedIds={selectedIds} onSelect={onSelect} />}
    <div><UtenzeCreateSubjectTrigger token={token} variant="secondary" buttonContent="Crea destinatario in Utenze" onCreated={(subject) => {
      onSelect({
        id: subject.id,
        display_name: subject.person ? `${subject.person.cognome} ${subject.person.nome}` : subject.company?.ragione_sociale ?? subject.source_name_raw,
        codice_fiscale: subject.person?.codice_fiscale ?? subject.company?.codice_fiscale ?? null,
        partita_iva: subject.company?.partita_iva ?? null,
      });
    }} /></div>
  </div>;
}

function RecipientResults({ results, selectedIds, onSelect }: {
  results: NoticeRecipient[];
  selectedIds: readonly string[];
  onSelect: (value: NoticeRecipient) => void;
}) {
  if (!results.length) return <p role="status" className="text-sm text-slate-600">Nessun destinatario trovato.</p>;
  return <ul aria-label="Risultati Utenze" className="max-h-64 divide-y overflow-y-auto rounded-xl border border-[#e3e9e3]">
    {results.map(value => <RecipientResultRow key={value.id} value={value} selected={selectedIds.includes(value.id)} onSelect={onSelect} />)}
  </ul>;
}

function RecipientResultRow({ value, selected, onSelect }: {
  value: NoticeRecipient;
  selected: boolean;
  onSelect: (value: NoticeRecipient) => void;
}) {
  return <li>
    <button type="button" className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-emerald-50 focus-visible:bg-emerald-50 disabled:opacity-60" disabled={selected} onClick={() => onSelect(value)}>
      <span className="min-w-0">
        <strong className="block break-words text-sm text-slate-900">{value.display_name}</strong>
        <span className="block break-words text-xs text-slate-600">{value.codice_fiscale ?? value.partita_iva}</span>
      </span>
      <span className="shrink-0 rounded-full bg-[#e6eee6] px-2.5 py-1 text-xs font-semibold text-[#315447]">{selected ? "Selezionato" : "Seleziona"}</span>
    </button>
  </li>;
}
