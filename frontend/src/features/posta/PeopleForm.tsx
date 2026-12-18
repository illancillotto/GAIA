"use client";

import { useState } from "react";

import { sendPosta, useAction, usePosta } from "./api";
import type { AdminMailbox, Grant, Person } from "./types";

type Props = { mailbox: AdminMailbox; onDone: () => void; onCancel: () => void };

function Editor({ mailbox, people, saved, onDone, onCancel }: Props & { people: Person[]; saved: Grant[] }) {
  const [grants, setGrants] = useState(saved);
  const { busy, error, run } = useAction();
  const names = new Map(people.map((person) => [person.id, person.name]));
  const free = people.filter((person) => !grants.some((grant) => grant.user_id === person.id));
  const save = () => run(async () => {
    await sendPosta("PUT", `/gestione/caselle/${mailbox.id}/accessi`, grants);
    onDone();
  });
  return <section aria-label={`Persone di ${mailbox.name}`} className="space-y-3">
    <p className="text-sm text-gray-600">I super amministratori vedono già tutte le caselle. Qui scegli chi altro può consultare questa.</p>
    <ul className="divide-y divide-gray-100">
      {grants.map((grant) => {
        const name = names.get(grant.user_id) ?? "Utente non più attivo";
        return <li key={grant.user_id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
          <span className="min-w-40 flex-1 font-medium">{name}</span>
          <label className="flex items-center gap-2"><input type="checkbox" checked={grant.can_delete}
            onChange={(event) => setGrants(grants.map((item) => item === grant ? { ...item, can_delete: event.target.checked } : item))} /> Può anche eliminare da GAIA</label>
          <button type="button" className="text-rose-700 underline" aria-label={`Togli ${name}`} onClick={() => setGrants(grants.filter((item) => item !== grant))}>Togli</button>
        </li>;
      })}
    </ul>
    <label className="block text-sm">Aggiungi una persona
      <select className="form-control mt-1" value="" onChange={(event) => setGrants([...grants, { user_id: Number(event.target.value), can_delete: false }])}>
        <option value="" disabled>Scegli…</option>
        {free.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
      </select>
    </label>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    <div className="flex flex-wrap gap-2">
      <button type="button" className="btn-primary" disabled={busy} onClick={save}>Salva gli accessi</button>
      <button type="button" className="btn-secondary" disabled={busy} onClick={onCancel}>Annulla</button>
    </div>
  </section>;
}

export function PeopleForm(props: Props) {
  const people = usePosta<Person[]>("/gestione/persone");
  const saved = usePosta<Grant[]>(`/gestione/caselle/${props.mailbox.id}/accessi`);
  const error = people.error ?? saved.error;
  if (error) return <p role="alert" className="text-sm text-red-700">{error}</p>;
  if (!people.data || !saved.data) return <p role="status" className="text-sm text-gray-500">Caricamento delle persone…</p>;
  return <Editor {...props} people={people.data} saved={saved.data} />;
}
