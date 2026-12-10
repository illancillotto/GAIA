"use client";

import { useState } from "react";

import type { SubjectOption } from "@/types/ruolo-crea-avviso";

import { NewSubjectForm } from "./new-subject-form";
import { Card, ErrorNote, Table, useDebounced, useResource, type Access } from "./shared";

export const SEARCH_DELAY_MS = 300;

export function subjectCode(subject: SubjectOption): string {
  return subject.codice_fiscale ?? subject.partita_iva ?? "—";
}

function subjectAddress(subject: SubjectOption): string {
  return [subject.indirizzo, subject.cap, subject.comune].filter(Boolean).join(" ") || "—";
}

type Props = { access: Access; selected: SubjectOption | null; onSelect: (subject: SubjectOption) => void };

export function SubjectStep({ access, selected, onSelect }: Props) {
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const term = useDebounced(query.trim(), SEARCH_DELAY_MS);
  const path = term.length >= 3 ? `/soggetti?q=${encodeURIComponent(term)}` : null;
  const results = useResource<SubjectOption[]>(access.token, path);
  return <Card title="Contribuente">
    {selected && <p className="text-sm text-slate-700">Selezionato: <strong>{selected.display_name}</strong> ({subjectCode(selected)})</p>}
    <label className="block text-sm text-slate-700">
      Cerca per nome, codice fiscale o partita IVA
      <input value={query} onChange={(event) => setQuery(event.target.value)} className="form-control" placeholder="Almeno 3 caratteri" />
    </label>
    <ErrorNote error={results.error} />
    {results.data && <SubjectResults subjects={results.data} onSelect={onSelect} />}
    {access.canManage && !creating && <button type="button" className="btn-secondary" onClick={() => setCreating(true)}>Nuova anagrafica</button>}
    {creating && <NewSubjectForm token={access.token} onCreated={onSelect} onClose={() => setCreating(false)} />}
  </Card>;
}

function SubjectResults({ subjects, onSelect }: { subjects: SubjectOption[]; onSelect: (subject: SubjectOption) => void }) {
  if (subjects.length === 0) return <p className="text-sm text-slate-600">Nessuna anagrafica trovata.</p>;
  return <Table label="Anagrafiche trovate" head={["Nominativo", "Codice", "Indirizzo", ""]}>
    {subjects.map((subject) => <tr key={subject.subject_id}>
      <td>{subject.display_name}</td>
      <td>{subjectCode(subject)}</td>
      <td>{subjectAddress(subject)}</td>
      <td><button type="button" className="btn-secondary" onClick={() => onSelect(subject)}>Seleziona {subject.display_name}</button></td>
    </tr>)}
  </Table>;
}
