"use client";

import { useState } from "react";

import { AlertBanner } from "@/components/ui/alert-banner";
import { sendSurvey } from "@/lib/riordino-survey-api";
import type { SurveyContactCreate, SurveyContactDetail, SurveyContactInput, SurveyPuntoFiscoResult } from "@/types/riordino-survey";
import { ContactForm } from "./contact-form";
import { CommandNote, Dialog, Field, useCommand } from "./shared";

type Props = { token: string; surveyId: string; onClose: () => void; onAdded: (contact: SurveyContactDetail) => void };

/** The data pasted from PuntoFisco only fill the form: nothing is saved until it is confirmed. */
export function AddContactDialog({ token, surveyId, onClose, onAdded }: Props) {
  const [text, setText] = useState("");
  const [parsed, setParsed] = useState<(SurveyPuntoFiscoResult & { reading: number }) | null>(null);
  const reader = useCommand();
  const saver = useCommand();

  const read = () => void reader.run(async () => {
    const result = await sendSurvey<SurveyPuntoFiscoResult>(token, "POST", "/parse-puntofisco", { text });
    setParsed((current) => ({ ...result, reading: (current?.reading ?? 0) + 1 }));
    return "Dati letti: controllali qui sotto e conferma.";
  });
  const save = (values: SurveyContactInput) => void saver.run(async () => {
    const body: SurveyContactCreate = { ...values, source: parsed ? "puntofisco" : "manuale" };
    onAdded(await sendSurvey<SurveyContactDetail>(token, "POST", `/${surveyId}/contacts`, body));
  });

  return (
    <Dialog title="Aggiungi persona" onClose={onClose}>
      <div className="space-y-3 rounded-2xl bg-gray-50 p-4">
        <Field label="Incolla qui i dati copiati da PuntoFisco">
          <textarea rows={5} maxLength={50_000} className="form-control h-auto py-2" value={text} onChange={(event) => setText(event.target.value)} />
        </Field>
        <button type="button" className="btn-secondary" disabled={reader.busy || !text.trim()} onClick={read}>Leggi i dati</button>
        <CommandNote command={reader} />
      </div>
      {parsed?.warnings.length ? (
        <AlertBanner title="Da controllare"><ul className="list-disc pl-5">{parsed.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul></AlertBanner>
      ) : null}
      <ContactForm key={parsed?.reading ?? 0} label="Dati della persona" initial={parsed?.fields ?? {}} submit="Conferma e aggiungi" busy={saver.busy} onSubmit={save} />
      <CommandNote command={saver} />
    </Dialog>
  );
}
