"use client";

import { useState, type FormEvent } from "react";

import { Badge } from "@/components/ui/badge";
import { openSurveyPdf, readSurveyFile, sendSurvey } from "@/lib/riordino-survey-api";
import type { PosteDispatchItem, PosteDispatchRecipient } from "@/types/ruolo-poste-dispatch";
import { euro, letterStatus } from "./poste-labels";
import { CommandNote, Field, useCommand, type Access } from "./shared";

const EDITABLE = ["address_pending", "address_review", "address_ok", "draft_error"];
const CANCELLABLE = [...EDITABLE, "draft_created", "draft_priced", "draft_uncertain", "letter_missing"];
const FIELDS: readonly (readonly [keyof PosteDispatchRecipient, string])[] = [
  ["name", "Nome"],
  ["name_extra", "Seconda riga del nome"],
  ["address", "Via e numero"],
  ["cap", "CAP"],
  ["city", "Comune"],
  ["province", "Provincia"],
];

function tone(status: string): "success" | "danger" | "warning" | "info" | "neutral" {
  if (status === "sent") return "success";
  if (status === "draft_error" || status === "letter_missing") return "danger";
  if (status === "address_review" || status === "draft_uncertain") return "warning";
  return status === "draft_priced" ? "info" : "neutral";
}

function RecipientForm({ recipient, busy, onSave }: { recipient: PosteDispatchRecipient; busy: boolean; onSave: (recipient: PosteDispatchRecipient) => void }) {
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    onSave(Object.fromEntries(FIELDS.map(([key]) => [key, String(form.get(key)).trim()])) as unknown as PosteDispatchRecipient);
  };
  return (
    <form aria-label="Correggi destinatario" className="grid gap-3 md:grid-cols-2" onSubmit={save}>
      {FIELDS.map(([key, label]) => <Field key={key} label={label}><input name={key} className="form-control" maxLength={120} defaultValue={recipient[key]} /></Field>)}
      <p className="text-sm text-gray-500 md:col-span-2">Vale per questa spedizione. Per correggere anche l&apos;anagrafica apri la persona nella scheda Persone.</p>
      <div><button type="submit" className="btn-primary" disabled={busy}>Salva destinatario</button></div>
    </form>
  );
}

function LetterNotes({ item }: { item: PosteDispatchItem }) {
  const { reason, problems = [], suggestions = [] } = item.address_review ?? {};
  return (
    <>
      {reason ? <p className="text-sm text-amber-800">{[reason, ...problems].join(" · ")}</p> : null}
      {suggestions.length > 0 ? <p className="text-sm text-gray-600">Indirizzi proposti da Poste: {suggestions.join(" | ")}</p> : null}
      {item.status === "letter_missing" ? <p className="text-sm text-rose-800">Non è fra le bozze né nell&apos;archivio di Poste. Controlla sul sito se è partita: solo se non lo è, annulla questa lettera e preparala di nuovo.</p> : null}
      {item.error_detail ? <p className="text-sm text-rose-800">{item.error_detail}</p> : null}
    </>
  );
}

type Props = { access: Access; path: string; item: PosteDispatchItem; onChanged: () => void };

export function PosteLetter({ access, path, item, onChanged }: Props) {
  const { token, canManage } = access;
  const { recipient, status } = item;
  const [editing, setEditing] = useState(false);
  const command = useCommand();
  const act = (action: () => Promise<unknown>) => void command.run(async () => { await action(); setEditing(false); onChanged(); });
  const open = () => void command.run(() => openSurveyPdf(() => readSurveyFile(token, `${path}/document`), "lettera.pdf"));
  return (
    <li className="space-y-2 rounded-2xl border border-gray-200 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-medium text-gray-900">{recipient.name} {recipient.name_extra}</p>
          <p className="text-sm text-gray-500">{recipient.address}, {recipient.cap} {recipient.city} {recipient.province}{item.price_amount === null ? "" : ` · ${euro(item.price_amount)}`}</p>
        </div>
        <Badge variant={tone(status)}>{letterStatus(status)}</Badge>
      </div>
      <LetterNotes item={item} />
      <CommandNote command={command} />
      <div className="flex flex-wrap gap-2">
        {status === "sent" || status === "cancelled" ? null : <button type="button" className="btn-secondary" disabled={command.busy} onClick={open}>Vedi lettera</button>}
        {canManage && EDITABLE.includes(status) ? <button type="button" className="btn-secondary" disabled={command.busy} aria-expanded={editing} onClick={() => setEditing(!editing)}>Correggi destinatario</button> : null}
        {canManage && status === "address_review" ? <button type="button" className="btn-secondary" disabled={command.busy} onClick={() => act(() => sendSurvey(token, "POST", `${path}/manual-address`))}>Usa indirizzo manuale</button> : null}
        {canManage && CANCELLABLE.includes(status) ? <button type="button" className="btn-secondary" disabled={command.busy} onClick={() => act(() => sendSurvey(token, "POST", `${path}/cancel`))}>Annulla lettera</button> : null}
      </div>
      {editing ? <RecipientForm recipient={recipient} busy={command.busy} onSave={(value) => act(() => sendSurvey(token, "PUT", `${path}/recipient`, value))} /> : null}
    </li>
  );
}
