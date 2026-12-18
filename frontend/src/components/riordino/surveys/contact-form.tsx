"use client";

import { useState, type FormEvent } from "react";

import type { SurveyContactInput, SurveyContactKind, SurveyContactRow } from "@/types/riordino-survey";
import { Field } from "./shared";

type TextKey = Exclude<keyof SurveyContactInput, "kind" | "deceased" | "notes">;
type Spec = { key: TextKey; label: string; type?: string; max: number; required?: boolean };

const NAMES: Record<SurveyContactKind, Spec[]> = {
  PF: [
    { key: "last_name", label: "Cognome", max: 255, required: true },
    { key: "first_name", label: "Nome", max: 255, required: true },
    { key: "birth_date", label: "Data di nascita", type: "date", max: 10 },
    { key: "birth_place", label: "Luogo di nascita", max: 255 },
  ],
  PG: [{ key: "company_name", label: "Denominazione", max: 255, required: true }],
};
const CONTACTS: Spec[] = [
  { key: "address", label: "Via e numero", max: 255 },
  { key: "cap", label: "CAP", max: 16 },
  { key: "city", label: "Comune", max: 255 },
  { key: "province", label: "Provincia (sigla)", max: 2 },
  { key: "phone", label: "Telefono", type: "tel", max: 64 },
  { key: "email", label: "Email", type: "email", max: 255 },
];
const TAX_CODE: Spec = { key: "tax_code", label: "Codice fiscale", max: 32, required: true };

/** The list keeps a company under its display name only. */
export function contactValues(contact: SurveyContactRow): SurveyContactInput {
  return { ...contact, company_name: contact.kind === "PG" ? contact.display_name : null };
}

function readForm(form: FormData, kind: SurveyContactKind): SurveyContactInput {
  const text = (key: string) => String(form.get(key)).trim() || null;
  const values = Object.fromEntries([TAX_CODE, ...NAMES[kind], ...CONTACTS].map(({ key }) => [key, text(key)]));
  return { ...values, kind, deceased: form.get("deceased") === "on", notes: text("notes") };
}

type Props = { label: string; initial: SurveyContactInput; submit: string; busy: boolean; readOnly?: boolean; onSubmit: (values: SurveyContactInput) => void };

export function ContactForm({ label, initial, submit, busy, readOnly = false, onSubmit }: Props) {
  const [kind, setKind] = useState<SurveyContactKind>(initial.kind ?? "PF");
  function send(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    onSubmit(readForm(new FormData(event.currentTarget), kind));
  }
  return (
    <form aria-label={label} onSubmit={send}>
      <fieldset disabled={busy || readOnly} className="grid gap-4 md:grid-cols-2">
        <Field label="Tipo">
          <select className="form-control" value={kind} onChange={(event) => setKind(event.target.value as SurveyContactKind)}>
            <option value="PF">Persona</option>
            <option value="PG">Società o ente</option>
          </select>
        </Field>
        {[TAX_CODE, ...NAMES[kind], ...CONTACTS].map(({ key, label: text, type = "text", max, required }) => (
          <Field key={key} label={text}>
            <input name={key} type={type} className="form-control" maxLength={max} required={required} defaultValue={initial[key] ?? ""} />
          </Field>
        ))}
        <Field label="Note" wide>
          <textarea name="notes" rows={2} className="form-control h-auto py-2" defaultValue={initial.notes ?? ""} />
        </Field>
        <label className="flex items-center gap-2 text-sm text-gray-700 md:col-span-2">
          <input name="deceased" type="checkbox" className="h-5 w-5" defaultChecked={initial.deceased ?? false} />
          Persona deceduta (non riceve la lettera)
        </label>
        {readOnly ? null : <div className="md:col-span-2"><button type="submit" className="btn-primary">{submit}</button></div>}
      </fieldset>
    </form>
  );
}
