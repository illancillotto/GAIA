"use client";

import { useCallback, useEffect, useState } from "react";

import { UserMapsChecklist } from "@/components/gis/user-maps-checklist";
import { listGisPeopleMaps } from "@/lib/api/gis-user-maps";
import type { GisPersonMaps } from "@/types/gis-user-maps";

function usePeopleMaps(token: string | null) {
  const [people, setPeople] = useState<GisPersonMaps[] | null>(null);
  const [error, setError] = useState(false);
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((value) => value + 1), []);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    listGisPeopleMaps(token)
      .then((result) => {
        if (cancelled) return;
        setPeople(result.items);
        setError(false);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [token, version]);

  return { people, error, refresh };
}

function matches(person: GisPersonMaps, query: string): boolean {
  const name = person.name.toLowerCase();
  return query.toLowerCase().split(/\s+/).every((word) => name.includes(word));
}

function mapsLabel(person: GisPersonMaps): string {
  if (!hasMaps(person)) return "Nessuna";
  if (person.sees_all) return "Tutte";
  return person.visible_count === 1 ? "1 mappa" : `${person.visible_count} mappe`;
}

function hasMaps(person: GisPersonMaps): boolean {
  return person.sees_all || (person.can_receive_maps && person.visible_count > 0);
}

/** A sinistra le persone e quante mappe vedono, a destra le spunte di chi si è scelto. */
export function PeopleMaps({ token }: { token: string | null }) {
  const { people, error, refresh } = usePeopleMaps(token);
  const [selected, setSelected] = useState<GisPersonMaps | null>(null);

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(18rem,24rem)_minmax(0,1fr)]">
      <section aria-label="Persone" className={`rounded-2xl border border-gray-200 bg-white p-5 shadow-sm ${selected ? "hidden lg:block" : ""}`}>
        {error ? <p className="mb-4 text-sm text-red-700" role="alert">Elenco delle persone non disponibile. Ricarica la pagina.</p> : null}
        {people ? <PeopleList people={people} selectedId={selected?.user_id} onSelect={setSelected} /> : null}
        {!people && !error ? <p className="text-sm text-gray-500" role="status">Caricamento persone...</p> : null}
      </section>
      <section aria-label="Mappe della persona" className={`rounded-2xl border border-gray-200 bg-white p-5 shadow-sm ${selected ? "" : "hidden lg:block"}`}>
        {selected ? (
          <>
            <button className="btn-secondary mb-5 lg:hidden" type="button" onClick={() => setSelected(null)}>Torna alle persone</button>
            <SelectedPerson key={selected.user_id} person={selected} onSaved={refresh} />
          </>
        ) : (
          <p className="py-16 text-center text-base text-gray-600">Scegli una persona dall&apos;elenco: qui compaiono le sue mappe.</p>
        )}
      </section>
    </div>
  );
}

function SelectedPerson({ person, onSaved }: { person: GisPersonMaps; onSaved: () => void }) {
  if (person.sees_all) {
    return (
      <>
        <h3 className="text-base font-semibold text-gray-900">{person.name} vede tutte le mappe</h3>
        <p className="mt-2 text-sm text-gray-600">È amministratore di GAIA, quindi non c&apos;è nulla da scegliere.</p>
      </>
    );
  }
  return (
    <UserMapsChecklist
      user={{ id: person.user_id, username: person.name, full_name: person.name, is_active: true, module_gis: person.can_receive_maps }}
      onSaved={onSaved}
    />
  );
}

type PeopleListProps = { people: GisPersonMaps[]; selectedId?: number; onSelect: (person: GisPersonMaps) => void };

function PeopleList({ people, selectedId, onSelect }: PeopleListProps) {
  const [query, setQuery] = useState("");
  const found = query.trim() ? people.filter((person) => matches(person, query.trim())) : people;
  return (
    <>
      <label className="block text-sm font-semibold text-gray-900">
        Cerca una persona
        <input className="form-control mt-2 text-base" type="search" autoComplete="off" placeholder="Nome o cognome" value={query} onChange={(event) => setQuery(event.target.value)} />
      </label>
      {found.length === 0 ? <p className="mt-4 text-sm text-gray-600">Nessuna persona trovata.</p> : null}
      <div className="mt-4 space-y-5 lg:max-h-[calc(100vh-22rem)] lg:overflow-y-auto">
        <PeopleGroup title="Vedono le mappe" people={found.filter(hasMaps)} selectedId={selectedId} onSelect={onSelect} />
        <PeopleGroup title="Non vedono nessuna mappa" people={found.filter((person) => !hasMaps(person))} selectedId={selectedId} onSelect={onSelect} />
      </div>
    </>
  );
}

function PeopleGroup({ title, people, selectedId, onSelect }: PeopleListProps & { title: string }) {
  if (people.length === 0) return null;
  return (
    <div>
      <h3 className="text-sm font-semibold text-gray-700">{title} ({people.length})</h3>
      <ul className="mt-2 divide-y divide-gray-100 rounded-xl border border-gray-200" aria-label={title}>
        {people.map((person) => {
          const active = person.user_id === selectedId;
          return (
            <li key={person.user_id}>
              <button className={`flex min-h-12 w-full items-center justify-between gap-3 px-4 py-2 text-left ${active ? "bg-[#EAF3E8]" : "hover:bg-[#f6faf6]"}`} type="button" aria-pressed={active} onClick={() => onSelect(person)}>
                <span className="text-sm font-medium text-gray-900">{person.name}</span>
                <span className="shrink-0 text-sm text-gray-600">{mapsLabel(person)}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
