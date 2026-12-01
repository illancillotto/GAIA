"use client";

import { useState, type FormEvent } from "react";
import { UtenzeCreateSubjectTrigger } from "@/components/utenze/utenze-create-subject-trigger";
import { getUtenzeSubjects } from "@/lib/api";
import type { UtenzeSubjectListItem } from "@/types/api";

export type NoticeRecipient = Pick<UtenzeSubjectListItem, "id" | "display_name" | "codice_fiscale" | "partita_iva">;

export function NoticeRecipientPicker({ token, onSelect }: { token: string; onSelect: (value: NoticeRecipient) => void }) {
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

  return <section className="space-y-3">
    <form onSubmit={search} className="flex flex-wrap items-end gap-3">
      <label className="grow">Cerca il destinatario in Utenze
        <input className="form-control block w-full" name="subject" placeholder="Nome, cognome o CF/P.IVA" required minLength={3} value={query} onChange={(event) => setQuery(event.target.value)} />
      </label>
      <button className="btn-secondary" disabled={busy}>Cerca</button>
    </form>
    {error && <p role="alert">{error}</p>}
    {results?.length === 0 && <p>Nessun destinatario trovato.</p>}
    {!!results?.length && <ul aria-label="Risultati Utenze" className="divide-y rounded-lg border">
      {results.map((value) => <li key={value.id}><button type="button" className="w-full px-3 py-2 text-left hover:bg-emerald-50 focus-visible:bg-emerald-50" onClick={() => onSelect(value)}>
        <strong>{value.display_name}</strong> · {value.codice_fiscale ?? value.partita_iva}
      </button></li>)}
    </ul>}
    <UtenzeCreateSubjectTrigger token={token} variant="secondary" buttonContent="Crea destinatario in Utenze" onCreated={(subject) => {
      onSelect({
        id: subject.id,
        display_name: subject.person ? `${subject.person.cognome} ${subject.person.nome}` : subject.company?.ragione_sociale ?? subject.source_name_raw,
        codice_fiscale: subject.person?.codice_fiscale ?? subject.company?.codice_fiscale ?? null,
        partita_iva: subject.company?.partita_iva ?? null,
      });
    }} />
  </section>;
}
