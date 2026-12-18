"use client";

import { useState, type ChangeEvent } from "react";

import { openSurveyPdf, readSurveyFile, sendSurvey, uploadSurveyFile } from "@/lib/riordino-survey-api";
import type { SurveyContactDetail, SurveyDeclaration, SurveyDeclarationConfig, SurveyDeclarationInput, SurveyParcel } from "@/types/riordino-survey";
import { DeclarationBadge } from "./contact-list";
import { CommandNote, Field, useCommand, type Access } from "./shared";

const OFFICIAL_KEY = "gaia.riordino.funzionario";
const MAX_FILE_BYTES = 15 * 1024 * 1024;

/** Same wording as the printed form, which lists every parcel when this box is empty. */
function parcelLine(parcel: SurveyParcel): string {
  const parts: [string | null, string][] = [
    [parcel.comune, ""], [parcel.sezione, "sez. "], [parcel.foglio, "foglio "], [parcel.particella, "part. "],
    [parcel.sub, "sub "], [parcel.riordino_code, "rif. "], [parcel.maglia, "maglia "], [parcel.lotto, "lotto "],
  ];
  return parts.filter(([value]) => value).map(([value, label]) => `${label}${value}`).join(" ");
}

function today(): string {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, "0")).join("-");
}

function startingValues(contact: SurveyContactDetail, config: SurveyDeclarationConfig): SurveyDeclarationInput {
  if (contact.declaration) {
    const { parcels_text, provenance, possession_over_20_years, authorizes_merge, place, signed_on, official_name } = contact.declaration;
    return { parcels_text, provenance, possession_over_20_years, authorizes_merge, place, signed_on, official_name };
  }
  return {
    parcels_text: contact.parcels.map(parcelLine).join("\n"), provenance: "", possession_over_20_years: false, authorizes_merge: false,
    place: config.default_place || null, signed_on: today(), official_name: window.localStorage.getItem(OFFICIAL_KEY),
  };
}

type FieldsProps = { values: SurveyDeclarationInput; disabled: boolean; onChange: (changes: Partial<SurveyDeclarationInput>) => void };

function DeclarationFields({ values, disabled, onChange }: FieldsProps) {
  return (
    <fieldset disabled={disabled} className="grid gap-4 md:grid-cols-3">
      <div className="space-y-4 md:col-span-3">
        <Field label="Identificativo catastale o lotto assegnato">
          <textarea rows={3} className="form-control h-auto py-2" value={values.parcels_text} onChange={(event) => onChange({ parcels_text: event.target.value })} />
        </Field>
        <Field label="Provenienza del terreno">
          <textarea rows={4} placeholder="Es. ricevuto in eredità dal padre" className="form-control h-auto py-2" value={values.provenance} onChange={(event) => onChange({ provenance: event.target.value })} />
        </Field>
        <label className="flex items-start gap-3 text-sm text-gray-800">
          <input type="checkbox" className="h-5 w-5 shrink-0" checked={values.possession_over_20_years} onChange={(event) => onChange({ possession_over_20_years: event.target.checked })} />
          Possiede i terreni da oltre 20 anni, in modo pubblico, pacifico e ininterrotto
        </label>
        <label className="flex items-start gap-3 text-sm text-gray-800">
          <input type="checkbox" className="h-5 w-5 shrink-0" checked={values.authorizes_merge} onChange={(event) => onChange({ authorizes_merge: event.target.checked })} />
          Autorizza il Consorzio a variare le colture e ad accorpare i mappali del lotto
        </label>
      </div>
      <Field label="Luogo"><input className="form-control" maxLength={100} value={values.place ?? ""} onChange={(event) => onChange({ place: event.target.value })} /></Field>
      <Field label="Data"><input type="date" className="form-control" value={values.signed_on ?? ""} onChange={(event) => onChange({ signed_on: event.target.value || null })} /></Field>
      <Field label="Funzionario incaricato"><input className="form-control" maxLength={200} value={values.official_name ?? ""} onChange={(event) => onChange({ official_name: event.target.value })} /></Field>
    </fieldset>
  );
}

function SignedCopy({ access, path, declaration, onUploaded }: { access: Access; path: string; declaration: SurveyDeclaration | null; onUploaded: () => void }) {
  const command = useCommand();
  const signed = declaration?.has_signed_pdf ?? false;
  const open = () => void command.run(() => openSurveyPdf(() => readSurveyFile(access.token, `${path}/declaration/signed`), "dichiarazione-firmata.pdf"));
  function upload(event: ChangeEvent<HTMLInputElement>): void {
    // Choosing a file is not a change to the form around it.
    event.stopPropagation();
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    void command.run(async () => {
      if (file.size > MAX_FILE_BYTES) throw new Error("Il file supera 15 MB: fai una scansione più leggera.");
      await uploadSurveyFile(access.token, `${path}/declaration/signed`, file);
      onUploaded();
      return "Copia firmata caricata.";
    }).finally(() => { input.value = ""; });
  }
  return (
    <div className="space-y-3 rounded-2xl bg-gray-50 p-4">
      <p className="text-sm font-medium text-gray-900">Copia firmata{signed ? `: ${declaration?.signed_filename ?? "caricata"}` : ""}</p>
      {declaration ? null : <p className="text-sm text-gray-500">Prima salva e stampa il modulo, poi carica la copia firmata con il documento di identità.</p>}
      <div className="flex flex-wrap items-center gap-3">
        {signed ? <button type="button" className="btn-secondary" disabled={command.busy} onClick={open}>Vedi copia firmata</button> : null}
        {access.canManage && declaration ? (
          <label className={`btn-secondary cursor-pointer focus-within:ring-2 focus-within:ring-[#1D4E35] ${command.busy ? "opacity-60" : ""}`}>
            {signed ? "Sostituisci copia firmata" : "Carica copia firmata"}
            <input type="file" accept="application/pdf,image/jpeg,image/png" className="sr-only" disabled={command.busy} onChange={upload} />
          </label>
        ) : null}
      </div>
      <CommandNote command={command} />
    </div>
  );
}

type Props = { access: Access; config: SurveyDeclarationConfig; path: string; contact: SurveyContactDetail; onSaved: () => void; onUploaded: () => void };

/** The form filled in with the person at the desk: printing always saves first. */
export function DeclarationForm({ access, config, path, contact, onSaved, onUploaded }: Props) {
  const [values, setValues] = useState(() => startingValues(contact, config));
  const command = useCommand();
  const { token, canManage } = access;

  async function store(): Promise<void> {
    await sendSurvey(token, "PUT", `${path}/declaration`, values);
    window.localStorage.setItem(OFFICIAL_KEY, values.official_name ?? "");
    onSaved();
  }
  const save = () => void command.run(async () => { await store(); return "Modulo salvato."; });
  const print = () => void command.run(() => openSurveyPdf(async () => {
    if (canManage) await store();
    return readSurveyFile(token, `${path}/declaration.pdf`);
  }, "dichiarazione.pdf"));

  return (
    <div className="space-y-4">
      <DeclarationBadge status={contact.declaration_status} />
      <DeclarationFields values={values} disabled={!canManage || command.busy} onChange={(changes) => setValues((current) => ({ ...current, ...changes }))} />
      <div className="flex flex-wrap gap-2">
        {canManage ? <button type="button" className="btn-secondary" disabled={command.busy} onClick={save}>Salva</button> : null}
        {canManage || contact.declaration ? <button type="button" className="btn-primary" disabled={command.busy} onClick={print}>{canManage ? "Salva e stampa modulo" : "Stampa modulo"}</button> : null}
      </div>
      <CommandNote command={command} />
      <SignedCopy access={access} path={path} declaration={contact.declaration} onUploaded={onUploaded} />
    </div>
  );
}
