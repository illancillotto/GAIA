"use client";

import { useState, type FormEvent } from "react";

import { readCreaAvviso, sendCreaAvviso } from "@/lib/ruolo-crea-avviso-api";
import type { SubjectCreate, SubjectDetail, SubjectOption, SubjectType } from "@/types/ruolo-crea-avviso";

import { conflictSubjectId, ErrorNote, errorMessage } from "./shared";

type Field = { name: keyof SubjectCreate; label: string; required?: boolean };

const ADDRESS: Field[] = [
  { name: "indirizzo", label: "Indirizzo" }, { name: "comune", label: "Comune" }, { name: "cap", label: "CAP" },
  { name: "email", label: "Email" }, { name: "pec", label: "PEC" },
];

export const SUBJECT_FIELDS: Record<SubjectType, Field[]> = {
  person: [
    { name: "cognome", label: "Cognome", required: true }, { name: "nome", label: "Nome", required: true },
    { name: "codice_fiscale", label: "Codice fiscale", required: true }, ...ADDRESS,
  ],
  company: [
    { name: "ragione_sociale", label: "Ragione sociale", required: true }, { name: "partita_iva", label: "Partita IVA", required: true },
    { name: "codice_fiscale", label: "Codice fiscale (facoltativo)" }, ...ADDRESS,
  ],
};

/** Prefix of the fictitious codice fiscale that the backend assigns to a person without one. */
export const PROVISIONAL_PREFIX = "CODFISCASS";

export function isProvisionalCode(code: string | null | undefined): boolean {
  return Boolean(code?.toUpperCase().startsWith(PROVISIONAL_PREFIX));
}

export function subjectPayload(type: SubjectType, data: FormData, provisional = false): SubjectCreate {
  const payload: SubjectCreate = { subject_type: type };
  for (const { name } of SUBJECT_FIELDS[type]) {
    const value = String(data.get(name) ?? "").trim();
    if (value) Object.assign(payload, { [name]: value });
  }
  if (provisional && type === "person") {
    delete payload.codice_fiscale;
    payload.codice_provvisorio = true;
  }
  return payload;
}

function saveSubject(token: string, payload: SubjectCreate, detail?: SubjectDetail): Promise<SubjectOption> {
  return detail
    ? sendCreaAvviso(token, "PUT", `/soggetti/${detail.subject_id}`, payload)
    : sendCreaAvviso(token, "POST", "/soggetti", payload);
}

type FieldsProps = {
  type: SubjectType; detail?: SubjectDetail; provisional: boolean; onProvisional: (value: boolean) => void;
};

/** The form fields; with the fictitious code a person's codice fiscale is assigned by GAIA. */
function SubjectFields({ type, detail, provisional, onProvisional }: FieldsProps) {
  const fictitious = provisional && type === "person";
  return <>
    <div className="grid gap-3 md:grid-cols-2">
      {SUBJECT_FIELDS[type].map((field) => {
        const locked = fictitious && field.name === "codice_fiscale";
        return <label key={`${type}-${field.name}`} className="text-sm text-slate-700">
          {field.label}
          <input name={field.name} required={field.required && !locked} disabled={locked}
            placeholder={locked ? `${PROVISIONAL_PREFIX}… assegnato al salvataggio` : undefined}
            defaultValue={locked ? "" : String(detail?.[field.name] ?? "")} className="form-control" />
        </label>;
      })}
    </div>
    {type === "person" && <label className="flex items-start gap-2 text-sm text-slate-700">
      <input type="checkbox" checked={provisional} onChange={(event) => onProvisional(event.target.checked)} />
      <span>Senza codice fiscale: assegna un CF fittizio ({PROVISIONAL_PREFIX} + progressivo), da sostituire con quello vero quando arriva.</span>
    </label>}
  </>;
}

type Existing = { id: string; code: string };

type Props = { token: string; onCreated: (subject: SubjectOption) => void; onClose: () => void };

/** Creates a subject, or completes the one in `detail` starting from its current values. */
export function NewSubjectForm({ token, detail, onCreated, onClose }: Props & { detail?: SubjectDetail }) {
  const [type, setType] = useState<SubjectType>(detail?.subject_type ?? "person");
  const [provisional, setProvisional] = useState(isProvisionalCode(detail?.codice_fiscale));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [existing, setExisting] = useState<Existing | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const payload = subjectPayload(type, new FormData(event.currentTarget), provisional);
    setBusy(true);
    setError(null);
    setExisting(null);
    try {
      onCreated(await saveSubject(token, payload, detail));
    } catch (failure) {
      setError(errorMessage(failure));
      const id = conflictSubjectId(failure);
      if (id) setExisting({ id, code: payload.codice_fiscale ?? payload.partita_iva ?? "" });
    } finally {
      setBusy(false);
    }
  }

  async function pickExisting(found: Existing) {
    try {
      const subjects = await readCreaAvviso<SubjectOption[]>(token, `/soggetti?q=${encodeURIComponent(found.code)}`);
      const subject = subjects.find((item) => item.subject_id === found.id);
      if (subject) onCreated(subject);
      else setError("Anagrafica esistente non trovata: cercala per nome o codice.");
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }

  return <form aria-label={detail ? "Completa anagrafica" : "Nuova anagrafica"} onSubmit={submit} className="space-y-3 rounded-2xl border border-slate-200 p-4">
    <fieldset className="flex gap-4 text-sm" disabled={detail?.type_locked}>
      <legend className="sr-only">Tipo di soggetto</legend>
      <label><input type="radio" name="subject_type" checked={type === "person"} onChange={() => setType("person")} /> Persona fisica</label>
      <label><input type="radio" name="subject_type" checked={type === "company"} onChange={() => setType("company")} /> Società o ente</label>
    </fieldset>
    <SubjectFields type={type} detail={detail} provisional={provisional} onProvisional={setProvisional} />
    <ErrorNote error={error} />
    {existing && <button type="button" className="btn-secondary" onClick={() => pickExisting(existing)}>Usa l&apos;anagrafica esistente</button>}
    <div className="flex gap-2">
      <button type="submit" className="btn-primary" disabled={busy}>{detail ? "Salva e continua" : "Crea anagrafica"}</button>
      <button type="button" className="btn-secondary" onClick={onClose}>Annulla</button>
    </div>
  </form>;
}
