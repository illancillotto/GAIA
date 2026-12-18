"use client";

import { useState } from "react";

import { sendSurvey } from "@/lib/riordino-survey-api";
import type { SurveyContactRow, SurveyDeclarationConfig, SurveyDetail } from "@/types/riordino-survey";
import { ContactDialog } from "./contact-dialog";
import { ContactSearch, ContactTable, DeclarationBadge, useContacts } from "./contact-list";
import { CommandNote, Field, Panel, useCommand } from "./shared";
import type { SurveyTabProps } from "./survey-workspace";

const FILTERS = [["all", "Tutte"], ["no_declaration", "Da fare"]] as const;
const TEXTS: readonly (readonly [keyof SurveyDeclarationConfig, string, number])[] = [
  ["plan_reference", "Piano di riordino e numeri di pratica", 2],
  ["default_place", "Luogo proposto", 1],
  ["privacy_text", "Testo sulla privacy", 5],
  ["notes", "Testo della delega", 2],
];

/** Wording of the form, the same for everybody: rarely touched, so it stays closed. */
function FormTexts({ token, survey, onChanged }: { token: string; survey: SurveyDetail; onChanged: () => void }) {
  const [values, setValues] = useState(survey.declaration_config);
  const command = useCommand();
  const save = () => void command.run(async () => {
    await sendSurvey(token, "PATCH", `/${survey.id}`, { declaration_config: values });
    onChanged();
    return "Testi salvati.";
  });
  return (
    <details className="rounded-2xl border border-gray-200 p-4">
      <summary className="cursor-pointer text-sm font-medium text-gray-900">Testi del modulo, uguali per tutti</summary>
      <div className="mt-4 space-y-4">
        {TEXTS.map(([key, label, rows]) => (
          <Field key={key} label={label}>
            <textarea rows={rows} className="form-control h-auto py-2" value={values[key]} onChange={(event) => setValues({ ...values, [key]: event.target.value })} />
          </Field>
        ))}
        <button type="button" className="btn-secondary" disabled={command.busy} onClick={save}>Salva testi</button>
        <CommandNote command={command} />
      </div>
    </details>
  );
}

function DeclarationLine({ contact, canManage, onOpen }: { contact: SurveyContactRow; canManage: boolean; onOpen: () => void }) {
  const action = canManage && contact.declaration_status === "none" ? "Compila" : "Apri";
  return (
    <tr>
      <td><p className="font-medium">{contact.display_name}</p><p className="text-xs text-gray-500">{contact.tax_code}</p></td>
      <td><DeclarationBadge status={contact.declaration_status} /></td>
      <td><button type="button" className="btn-secondary" aria-label={`${action} ${contact.display_name}`} onClick={onOpen}>{action}</button></td>
    </tr>
  );
}

export function DeclarationsTab({ access, survey, revision, onChanged }: SurveyTabProps) {
  const view = useContacts(access.token, survey.id, revision);
  const [opened, setOpened] = useState<string | null>(null);
  return (
    <Panel title="Dichiarazioni">
      <p className="text-sm text-gray-600">{survey.declarations_signed} firmate, {survey.declarations_total} compilate in tutto.</p>
      <ContactSearch view={view} filters={FILTERS} />
      <ContactTable view={view} head={["Persona", "Dichiarazione", "Modulo"]} row={(contact) => <DeclarationLine key={contact.id} contact={contact} canManage={access.canManage} onOpen={() => setOpened(contact.id)} />} />
      {access.canManage ? <FormTexts token={access.token} survey={survey} onChanged={onChanged} /> : null}
      {opened ? <ContactDialog access={access} survey={survey} contactId={opened} initialView="dichiarazione" onChanged={onChanged} onClose={() => setOpened(null)} /> : null}
    </Panel>
  );
}
