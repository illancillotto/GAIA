"use client";

import { useEffect, useState } from "react";

import { UserMapsChecklist } from "@/components/gis/user-maps-checklist";
import { listAllApplicationUsers } from "@/lib/api";
import type { ApplicationUser } from "@/types/api";

const MAX_RESULTS = 8;

function displayName(user: ApplicationUser): string {
  return user.full_name?.trim() || user.username;
}

function matches(user: ApplicationUser, query: string): boolean {
  const text = `${user.full_name ?? ""} ${user.username} ${user.email}`.toLowerCase();
  return query.toLowerCase().split(/\s+/).every((word) => text.includes(word));
}

/** Prima la persona, poi le spunte. */
export function PeopleMaps({ token }: { token: string | null }) {
  const [users, setUsers] = useState<ApplicationUser[]>([]);
  const [error, setError] = useState(false);
  const [selected, setSelected] = useState<ApplicationUser | null>(null);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    listAllApplicationUsers(token)
      .then((items) => {
        if (!cancelled) setUsers(items.filter((user) => user.is_active));
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  return (
    <section className="max-w-3xl rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
      {error ? <p className="mb-4 text-sm text-red-700" role="alert">Elenco delle persone non disponibile. Ricarica la pagina.</p> : null}
      {selected ? (
        <>
          <button className="btn-secondary mb-5" type="button" onClick={() => setSelected(null)}>Scegli un&apos;altra persona</button>
          <UserMapsChecklist user={selected} />
        </>
      ) : (
        <PersonPicker users={users} onSelect={setSelected} />
      )}
    </section>
  );
}

function PersonPicker({ users, onSelect }: { users: ApplicationUser[]; onSelect: (user: ApplicationUser) => void }) {
  const [query, setQuery] = useState("");
  const found = query.trim() ? users.filter((user) => matches(user, query.trim())) : [];
  return (
    <>
      <label className="block text-base font-semibold text-gray-900">
        A chi vuoi dare le mappe?
        <input className="form-control mt-3 text-base" type="search" autoComplete="off" placeholder="Scrivi il nome o il cognome" value={query} onChange={(event) => setQuery(event.target.value)} />
      </label>
      {query.trim() && found.length === 0 ? <p className="mt-3 text-sm text-gray-600">Nessuna persona trovata.</p> : null}
      {found.length > 0 ? (
        <ul className="mt-3 divide-y divide-gray-100 rounded-2xl border border-gray-200" aria-label="Persone trovate">
          {found.slice(0, MAX_RESULTS).map((user) => (
            <li key={user.id}>
              <button className="w-full px-4 py-3 text-left hover:bg-[#f1f7f2]" type="button" onClick={() => onSelect(user)}>
                <span className="block text-sm font-medium text-gray-900">{displayName(user)}</span>
                <span className="block text-xs text-gray-500">{user.email}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {found.length > MAX_RESULTS ? <p className="mt-2 text-xs text-gray-500">Ce ne sono altre: scrivi anche il cognome.</p> : null}
    </>
  );
}
