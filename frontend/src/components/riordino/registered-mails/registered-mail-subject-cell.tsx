"use client";

import { useState } from "react";

import {
  linkRiordinoRegisteredMail,
  searchRiordinoRegistrySubjects,
  unlinkRiordinoRegisteredMail,
} from "@/lib/riordino-api";
import type { RiordinoRegisteredMail, RiordinoRegistrySubject } from "@/types/riordino";

type Props = {
  canManage: boolean;
  mail: RiordinoRegisteredMail;
  token: string;
  onUpdated: (mail: RiordinoRegisteredMail) => void;
};

const LINK_SOURCE_LABELS: Record<string, string> = {
  tax_code: "per codice fiscale",
  operator: "scelto dall'operatore",
};

const actionClass = "text-xs font-semibold text-[#1D4E35] hover:underline disabled:opacity-50";

function subjectLabel(subject: RiordinoRegistrySubject): string {
  return subject.tax_code ? `${subject.display_name} · ${subject.tax_code}` : subject.display_name;
}

function SubjectSearch({ token, busy, onPick }: { token: string; busy: boolean; onPick: (subjectId: string) => void }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<RiordinoRegistrySubject[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function search(): Promise<void> {
    try {
      setResults(await searchRiordinoRegistrySubjects(token, query.trim()));
      setError(null);
    } catch (searchError) {
      setError(searchError instanceof Error ? searchError.message : "Ricerca non riuscita");
    }
  }

  return (
    <div className="mt-2 space-y-2">
      <div className="flex gap-2">
        <input
          aria-label="Cerca soggetto"
          className="w-full rounded-lg border border-gray-200 px-2 py-1 text-xs"
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Nome o codice fiscale"
          value={query}
        />
        <button className={actionClass} disabled={query.trim().length < 3} onClick={() => void search()} type="button">
          Cerca
        </button>
      </div>
      {error ? <p className="text-xs text-red-700" role="alert">{error}</p> : null}
      {results?.length === 0 ? <p className="text-xs text-gray-500">Nessun soggetto trovato</p> : null}
      {results?.map((subject) => (
        <button className={`${actionClass} block`} disabled={busy} key={subject.subject_id} onClick={() => onPick(subject.subject_id)} type="button">
          Collega a {subjectLabel(subject)}
        </button>
      ))}
    </div>
  );
}

export function RegisteredMailSubjectCell({ canManage, mail, token, onUpdated }: Props) {
  const [busy, setBusy] = useState(false);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<RiordinoRegisteredMail>): Promise<void> {
    setBusy(true);
    try {
      onUpdated(await action());
      setSearching(false);
      setError(null);
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Operazione non riuscita");
    } finally {
      setBusy(false);
    }
  }

  const link = (subjectId: string) => void run(() => linkRiordinoRegisteredMail(token, mail.id, subjectId));

  if (mail.link) {
    return (
      <div>
        <p className="font-medium text-gray-900">{subjectLabel(mail.link)}</p>
        <p className="text-xs text-gray-500">Collegato {LINK_SOURCE_LABELS[mail.link.link_source] ?? mail.link.link_source}</p>
        {canManage ? (
          <button className={actionClass} disabled={busy} onClick={() => void run(() => unlinkRiordinoRegisteredMail(token, mail.id))} type="button">
            Scollega
          </button>
        ) : null}
        {error ? <p className="text-xs text-red-700" role="alert">{error}</p> : null}
      </div>
    );
  }

  return (
    <div>
      {mail.candidates.length === 0 ? <p className="text-xs text-gray-500">Nessun soggetto con questo codice fiscale</p> : null}
      {mail.candidates.map((subject) => (
        <div key={subject.subject_id}>
          <p className="text-xs text-gray-700">Candidato: {subjectLabel(subject)}</p>
          {canManage ? (
            <button className={actionClass} disabled={busy} onClick={() => link(subject.subject_id)} type="button">
              Collega
            </button>
          ) : null}
        </div>
      ))}
      {canManage && !searching ? (
        <button className={actionClass} onClick={() => setSearching(true)} type="button">
          Cerca in anagrafica
        </button>
      ) : null}
      {searching ? <SubjectSearch busy={busy} onPick={link} token={token} /> : null}
      {error ? <p className="text-xs text-red-700" role="alert">{error}</p> : null}
    </div>
  );
}
