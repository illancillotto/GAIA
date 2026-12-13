"use client";

import type { SubjectDetail, SubjectOption } from "@/types/ruolo-crea-avviso";

import { NewSubjectForm } from "./new-subject-form";
import { Card, ErrorNote, useResource } from "./shared";

const ADDRESS = [["indirizzo", "indirizzo"], ["comune", "comune"], ["cap", "CAP"]] as const;

function hasCode(subject: SubjectOption): boolean {
  return Boolean(subject.codice_fiscale || subject.partita_iva);
}

/** What the avviso needs and the anagrafica does not have: the code is mandatory, the address is not. */
export function missingData(subject: SubjectOption): string[] {
  const address = ADDRESS.filter(([field]) => !subject[field]).map(([, label]) => label);
  return hasCode(subject) ? address : ["codice fiscale o partita IVA", ...address];
}

type Props = { token: string; subject: SubjectOption; onReady: (subject: SubjectOption) => void; onBack: () => void };

/** Step between the search and the year: fills in the anagrafica before going on. */
export function CompleteSubject({ token, subject, onReady, onBack }: Props) {
  const detail = useResource<SubjectDetail>(token, `/soggetti/${subject.subject_id}/anagrafica`);
  return <Card title="Completa anagrafica">
    <p className="text-sm text-slate-700">
      <strong>{subject.display_name}</strong>: manca {missingData(subject).join(", ")}. I dati salvati qui aggiornano l&apos;anagrafica di Utenze.
    </p>
    <ErrorNote error={detail.error} />
    {detail.data && <NewSubjectForm token={token} detail={detail.data} onCreated={onReady} onClose={onBack} />}
    {detail.error && <button type="button" className="btn-secondary" onClick={onBack}>Torna alla ricerca</button>}
    {hasCode(subject) && <button type="button" className="btn-secondary" onClick={() => onReady(subject)}>Continua senza completare</button>}
  </Card>;
}
