"use client";

import { useState } from "react";

import { downloadSurveyFile, openSurveyPdf, readSurveyFile, sendSurvey } from "@/lib/riordino-survey-api";
import type { SurveyDetail, SurveyLetterConfig } from "@/types/riordino-survey";
import { LetterAreaFields, toAreaRows, toLetterArea } from "./letter-area";
import { LetterTableEditor } from "./letter-table";
import { PosteSection } from "./poste-section";
import { CommandNote, Field, Panel, useCommand, type Access } from "./shared";
import type { SurveyTabProps } from "./survey-workspace";

type TextKey = Exclude<keyof SurveyLetterConfig, "protocol_date" | "table">;
type TextSpec = readonly [key: TextKey, label: string, rows: number];

const BEFORE_TABLE: TextSpec[] = [
  ["subject", "Oggetto", 2],
  ["intro", "Testo iniziale", 6],
  ["request", "Cosa si chiede", 4],
  ["reception", "Dove e come presentarsi", 3],
];
const AFTER_TABLE: TextSpec[] = [
  ["contacts", "Contatti", 2],
  ["closing", "Saluti finali", 3],
];
const SIGNATURE: TextSpec[] = [
  ["signatory_title", "Qualifica di chi firma", 1],
  ["signatory", "Nome di chi firma", 1],
  ["internal_note", "Istruttoria (in piccolo, in fondo)", 1],
];

type EditorProps = { config: SurveyLetterConfig; disabled: boolean; onChange: (changes: Partial<SurveyLetterConfig>) => void };

function LetterFields({ config, disabled, onChange }: EditorProps) {
  const field = ([key, label, rows]: TextSpec) => (
    <Field key={key} label={label} wide={rows > 1}>
      {rows > 1
        ? <textarea rows={rows} className="form-control h-auto py-2" value={config[key]} onChange={(event) => onChange({ [key]: event.target.value })} />
        : <input className="form-control" value={config[key]} onChange={(event) => onChange({ [key]: event.target.value })} />}
    </Field>
  );
  return (
    <fieldset disabled={disabled} className="grid gap-4 md:grid-cols-2">
      {field(["protocol_number", "Numero di protocollo", 1])}
      <Field label="Data del protocollo">
        <input type="date" className="form-control" value={config.protocol_date ?? ""} onChange={(event) => onChange({ protocol_date: event.target.value || null })} />
      </Field>
      {BEFORE_TABLE.map(field)}
      <LetterTableEditor table={config.table} onChange={(table) => onChange({ table })} />
      {AFTER_TABLE.map(field)}
      {SIGNATURE.map(field)}
    </fieldset>
  );
}

type TextsProps = { access: Access; survey: SurveyDetail; dirty: boolean; onDirty: (dirty: boolean) => void; onChanged: () => void };

/** The preview shows what is written now: it saves the text first. */
function LetterTexts({ access, survey, dirty, onDirty, onChanged }: TextsProps) {
  const { token, canManage } = access;
  const path = `/${survey.id}`;
  const [config, setConfig] = useState(survey.letter_config);
  const command = useCommand();

  async function store(): Promise<void> {
    await sendSurvey(token, "PATCH", path, { letter_config: config });
    onDirty(false);
    onChanged();
  }
  const save = () => void command.run(async () => { await store(); return "Lettera salvata."; });
  const preview = () => void command.run(() => openSurveyPdf(async () => {
    if (dirty) await store();
    return readSurveyFile(token, `${path}/letter.pdf`);
  }, "lettera.pdf"));
  const download = () => void command.run(() => downloadSurveyFile(token, `${path}/letters.pdf`, `${survey.title} - lettere.pdf`));

  return (
    <Panel
      title="Testo della lettera"
      actions={<>
        <button type="button" className="btn-secondary" disabled={command.busy} onClick={preview}>{dirty ? "Salva e vedi anteprima" : "Anteprima"}</button>
        <button type="button" className="btn-secondary" disabled={command.busy || dirty || survey.selected_total === 0} onClick={download}>Scarica tutte ({survey.selected_total})</button>
        {canManage ? <button type="button" className="btn-primary" disabled={command.busy || !dirty} onClick={save}>Salva lettera</button> : null}
      </>}
    >
      <CommandNote command={command} />
      {command.busy ? <p role="status" className="text-sm text-gray-600">Attendere: con molte lettere può servire qualche minuto.</p> : null}
      <LetterFields config={config} disabled={!canManage || command.busy} onChange={(changes) => { setConfig((current) => ({ ...current, ...changes })); onDirty(true); }} />
    </Panel>
  );
}

/** Sheets named in the letter: changing them moves nobody in or out unless it is asked. */
function LetterSheets({ token, survey, onChanged }: { token: string; survey: SurveyDetail; onChanged: () => void }) {
  const [rows, setRows] = useState(() => toAreaRows(survey.letter_area));
  const [reselect, setReselect] = useState(false);
  const command = useCommand();
  const save = () => void command.run(async () => {
    const letterArea = toLetterArea(rows);
    if (!letterArea) throw new Error("Per ogni riga scrivi sia il comune sia i fogli.");
    await sendSurvey(token, "PATCH", `/${survey.id}`, { letter_area: letterArea, reselect });
    onChanged();
    return "Fogli salvati.";
  });
  return (
    <details className="rounded-[28px] border border-[#d8dfd3] bg-white p-5 shadow-panel">
      <summary className="cursor-pointer text-sm font-medium text-gray-900">Comuni e fogli citati nella lettera</summary>
      <div className="mt-4 space-y-4">
        <LetterAreaFields rows={rows} onChange={setRows} />
        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input type="checkbox" className="h-5 w-5" checked={reselect} onChange={(event) => setReselect(event.target.checked)} />
          Scegli di nuovo chi convocare in base a questi fogli (sostituisce le scelte fatte a mano)
        </label>
        <button type="button" className="btn-secondary" disabled={command.busy} onClick={save}>Salva fogli</button>
        <CommandNote command={command} />
      </div>
    </details>
  );
}

export function LetterTab({ access, survey, revision, onChanged }: SurveyTabProps) {
  const [dirty, setDirty] = useState(false);
  return (
    <div className="space-y-5">
      <LetterTexts access={access} survey={survey} dirty={dirty} onDirty={setDirty} onChanged={onChanged} />
      {access.canManage ? <LetterSheets token={access.token} survey={survey} onChanged={onChanged} /> : null}
      <PosteSection access={access} survey={survey} revision={revision} unsaved={dirty} onChanged={onChanged} />
    </div>
  );
}
