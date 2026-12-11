"use client";

import { useState } from "react";

import { previewScarichiBody, sendScarichi } from "@/lib/ruolo-scarichi-api";
import type { PayerCategory, ScarichiYear } from "@/types/ruolo-scarichi";
import { ErrorNote, useCommand, type Access } from "./shared";

export type Nav = { back: () => void; next: () => void };
type Field = "notice_text" | "notice_text_ente" | "notice_text_privato" | "payment_text";
type Texts = Record<Field, string>;

const TABS: { field: Field; label: string; kind: PayerCategory }[] = [
  { field: "notice_text", label: "Comuni", kind: "comune" },
  { field: "notice_text_ente", label: "Altri enti", kind: "ente" },
  { field: "notice_text_privato", label: "Privati", kind: "privato" },
  { field: "payment_text", label: "Pagamento (per tutti)", kind: "privato" },
];

const FIELDS: Field[] = ["notice_text", "notice_text_ente", "notice_text_privato", "payment_text"];

function initialTexts(source: ScarichiYear): Texts {
  return Object.fromEntries(FIELDS.map((field) => [field, source[field] ?? ""])) as Texts;
}

/** The Comunicazioni page only: the rest of the notice is fixed. Saved on every chosen year. */
export function TextsStep({ access, years, source, onSaved, nav }: { access: Access; years: number[]; source: ScarichiYear; onSaved: () => void; nav: Nav }) {
  const [texts, setTexts] = useState<Texts>(() => initialTexts(source));
  const [tab, setTab] = useState(0);
  const [dirty, setDirty] = useState(false);
  const command = useCommand(() => undefined);
  const current = TABS[tab];
  const kindText = current.field === "payment_text" ? texts.notice_text_privato : texts[current.field];

  const save = () => void command.run(async () => {
    await sendScarichi(access.token, "POST", "/wizard/texts", { years, ...texts });
    setDirty(false); onSaved();
  });
  const preview = () => void command.run(() => previewScarichiBody(access.token, "/wizard/preview", { years, category: current.kind, notice_text: kindText, payment_text: texts.payment_text }));

  return <div className="space-y-4">
    <h2 className="text-lg font-semibold">Il testo della pagina «Comunicazioni per il Contribuente»</h2>
    <p className="text-sm text-slate-600">
      Cambia solo il testo: prima pagina, tabelle e firma restano come sono. Ogni riga è un paragrafo; un titolo breve all&apos;inizio
      della riga chiuso dal punto (es. «Natura del tributo.») viene stampato in grassetto. Al posto di <code>{"{nome}"}</code>, <code>{"{anni}"}</code> e <code>{"{totale}"}</code> GAIA scrive i dati del contribuente.
    </p>
    <div role="tablist" aria-label="Testi per destinatario" className="flex flex-wrap gap-2">
      {TABS.map((item, index) => <button key={item.field} type="button" role="tab" aria-selected={index === tab} className={index === tab ? "btn-primary" : "btn-secondary"} onClick={() => setTab(index)}>{item.label}</button>)}
    </div>
    <textarea aria-label={`Testo: ${current.label}`} rows={16} className="form-textarea w-full" value={texts[current.field]}
      onChange={(event) => { setTexts({ ...texts, [current.field]: event.target.value }); setDirty(true); }} />
    <ErrorNote error={command.error} />
    <TextsActions access={access} state={{ busy: command.busy, dirty, complete: FIELDS.every((field) => texts[field].trim()), previewable: Boolean(kindText.trim() && texts.payment_text.trim()) }}
      actions={{ ...nav, preview, save }} />
  </div>;
}

type ActionState = { busy: boolean; dirty: boolean; complete: boolean; previewable: boolean };

function TextsActions({ access, state, actions }: { access: Access; state: ActionState; actions: Nav & { preview: () => void; save: () => void } }) {
  const { busy, dirty, complete, previewable } = state;
  return <>
    {!access.canApprove && <p className="text-sm text-amber-800">Per salvare il testo serve il permesso di approvazione sugli scarichi.</p>}
    <div className="flex flex-wrap gap-2">
      <button type="button" className="btn-secondary" onClick={actions.back}>Indietro</button>
      <button type="button" className="btn-secondary" disabled={busy || !previewable} onClick={actions.preview}>Vedi l&apos;anteprima</button>
      <button type="button" className="btn-primary" disabled={busy || !dirty || !complete || !access.canApprove} onClick={actions.save}>Salva il testo</button>
      <button type="button" className="btn-primary" disabled={dirty || !complete} onClick={actions.next}>Avanti: le bozze</button>
    </div>
    {dirty && <p role="status" className="text-sm text-amber-800">Testo modificato: salvalo per aggiornare le bozze e andare avanti.</p>}
  </>;
}
