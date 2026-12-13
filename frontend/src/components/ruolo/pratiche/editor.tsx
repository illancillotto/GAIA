"use client";

import { useEffect, useMemo, useState } from "react";

import { SubjectStep, subjectCode } from "@/components/ruolo/crea-avviso/subject-step";
import { sendPratiche } from "@/lib/ruolo-pratiche-api";
import type { SubjectOption } from "@/types/ruolo-crea-avviso";
import type { AvvisoGaia, CalcoloIn, CalcoloOut, Pratica } from "@/types/ruolo-pratiche";

import { formDaPratica, formNuovo, problema, toCalcolo, toPratica, type PraticaForm } from "./form";
import { ApplicantPanel, OptionsPanel } from "./options-panel";
import { ResultPanel } from "./result-panel";
import { RowsPanel } from "./rows-panel";
import { Card, ErrorNote, errorMessage, useCommand, useDebounced, usePratiche, type Access } from "./shared";

export const CALCOLO_DELAY_MS = 400;

type OnSaved = (pratica: Pratica) => void;

/** Local date: after midnight UTC would still be yesterday. */
export function oggi(now = new Date()): string {
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, "0")).join("-");
}

export function NewPratica({ access, onSaved }: { access: Access; onSaved: OnSaved }) {
  const [subject, setSubject] = useState<SubjectOption | null>(null);
  const avvisi = useAvvisi(access.token, subject?.subject_id ?? null);
  return <div className="space-y-6">
    {/* New registry records are created from Crea avviso: here there would be no notice to calculate. */}
    <SubjectStep access={{ ...access, canManage: false }} selected={subject} onSelect={setSubject} />
    <ErrorNote error={avvisi.error} />
    {subject && avvisi.data && <PraticaEditor key={subject.subject_id} access={access} onSaved={onSaved}
      initial={() => formNuovo({ id: subject.subject_id, nome: subject.display_name, codice: subjectCode(subject) }, avvisi.data!, oggi())} />}
  </div>;
}

export function EditPratica({ access, pratica, onSaved, onClose }: { access: Access; pratica: Pratica; onSaved: OnSaved; onClose: () => void }) {
  const avvisi = useAvvisi(access.token, pratica.subject_id);
  if (!avvisi.data) return avvisi.error ? <ErrorNote error={avvisi.error} /> : <p role="status">Caricamento avvisi...</p>;
  return <div className="space-y-6">
    <button type="button" className="btn-secondary" onClick={onClose}>Chiudi senza salvare</button>
    <PraticaEditor access={access} onSaved={onSaved} initial={() => formDaPratica(pratica, avvisi.data!)} />
  </div>;
}

function useAvvisi(token: string, subjectId: string | null) {
  return usePratiche<AvvisoGaia[]>(token, subjectId && `/avvisi?subject_id=${subjectId}`);
}

type Preview = { body: string | null; data: CalcoloOut | null; error: string | null };

/** The calculation made by GAIA, asked again once the form stops changing. */
function usePreview(token: string, calcolo: CalcoloIn | null) {
  const body = useMemo(() => calcolo && JSON.stringify(calcolo), [calcolo]);
  const ready = useDebounced(body, CALCOLO_DELAY_MS);
  const [result, setResult] = useState<Preview>({ body: null, data: null, error: null });
  useEffect(() => {
    if (ready === null) return;
    let active = true;
    sendPratiche<CalcoloOut>(token, "POST", "/calcolo", JSON.parse(ready)).then(
      (data) => active && setResult({ body: ready, data, error: null }),
      (error: unknown) => active && setResult({ body: ready, data: null, error: errorMessage(error) }),
    );
    return () => { active = false; };
  }, [token, ready]);
  const current = body !== null && result.body === body;
  return { data: current ? result.data : null, error: current ? result.error : null };
}

function PraticaEditor({ access, initial, onSaved }: { access: Access; initial: () => PraticaForm; onSaved: OnSaved }) {
  const [form, setForm] = useState(initial);
  const issue = problema(form);
  const calcolo = useMemo(() => (problema(form) ? null : toCalcolo(form)), [form]);
  const preview = usePreview(access.token, calcolo);
  const set = <K extends keyof PraticaForm>(campo: K) => (valore: PraticaForm[K]) => setForm((attuale) => ({ ...attuale, [campo]: valore }));
  return <div className="space-y-6">
    {form.perduti.length > 0 && <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
      GAIA non attribuisce più a questo contribuente: {form.perduti.join(", ")}. Salvando, queste righe escono dalla pratica.
    </p>}
    <RowsPanel righe={form.righe} onChange={set("righe")} />
    <OptionsPanel campi={form.campi} onChange={set("campi")} />
    <ApplicantPanel istanza={form.istanza} onChange={set("istanza")} />
    <Card title={`Calcolo per ${form.contribuente.nome}`}>
      <PreviewBody issue={issue} preview={preview} numeri={form.righe.filter((riga) => riga.inclusa).map((riga) => riga.avviso?.numero ?? null)} />
      {access.canManage && <SaveButton token={access.token} form={form} ready={preview.data !== null} onSaved={onSaved} />}
    </Card>
  </div>;
}

function PreviewBody({ issue, preview, numeri }: { issue: string | null; preview: { data: CalcoloOut | null; error: string | null }; numeri: (string | null)[] }) {
  if (issue) return <p className="text-sm text-amber-700">{issue}.</p>;
  if (preview.error) return <ErrorNote error={preview.error} />;
  return preview.data ? <ResultPanel risultato={preview.data.risultato} numeri={numeri} /> : <p role="status" className="text-sm text-slate-600">Calcolo in corso...</p>;
}

const NOOP = () => undefined;

function SaveButton({ token, form, ready, onSaved }: { token: string; form: PraticaForm; ready: boolean; onSaved: OnSaved }) {
  const command = useCommand(NOOP);
  const save = () => command.run(async () => {
    const body = toPratica(form);
    onSaved(form.praticaId
      ? await sendPratiche<Pratica>(token, "PUT", `/${form.praticaId}`, { ...body, versione: form.versione })
      : await sendPratiche<Pratica>(token, "POST", "", body));
  });
  return <>
    <ErrorNote error={command.error} />
    <button type="button" className="btn-primary" disabled={!ready || command.busy} onClick={() => void save()}>Salva bozza</button>
  </>;
}
