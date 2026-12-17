"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";

import { ComposerAttachments } from "@/components/communications/composer";
import { DispatchStatus } from "@/components/communications/dispatch-status";
import { MessageBodyEditor } from "@/components/communications/message-body-editor";
import { submitCommand, useComposer } from "@/components/communications/use-composer";
import type { Communication } from "@/types/communications";
import type { DispatchRow, ExtraDispatch, ScarichiNotice } from "@/types/ruolo-scarichi";
import { messagePath } from "./notice-dispatch";
import { useDialog } from "./notice-preview";
import { currentExtra, PecExtras, whom } from "./pec-extras";
import { ErrorNote, euro, useCommand, type Command } from "./shared";
import type { PecDraft } from "./use-pec-draft";

type Props = { token: string; notice: ScarichiNotice; row?: DispatchRow; draft: PecDraft; onNext: (() => void) | null; onClose: () => void; onSent: () => void };

/** «Scrivi PEC»: the notice and its files on the left, the message on the right, one payer at a time. */
export function PecDialog({ token, notice, row, draft, onNext, onClose, onSent }: Props) {
  const [dirty, setDirty] = useState(false);
  const [warned, setWarned] = useState(false);
  // A text being written is never thrown away by a single click.
  const leave = (go: () => void) => { if (dirty && !warned) setWarned(true); else { setDirty(false); setWarned(false); go(); } };
  useDialog(() => leave(onClose));
  // The answer for another notice, arrived late, must never show under this one.
  const message = draft.message?.source_entity_id === notice.id ? draft.message : null;
  return <div className="fixed inset-0 z-[70] !mt-0 flex items-center justify-center bg-black/45 p-2 sm:p-4">
    <div role="dialog" aria-modal="true" aria-label={`Scrivi PEC ${notice.name}`} className="flex h-[94vh] w-full max-w-[1400px] flex-col overflow-hidden rounded-[22px] border border-gray-200 bg-white shadow-2xl">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-5 py-3">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-slate-900">{notice.name}</h2>
          <p className="text-sm text-slate-600">Avviso n. {notice.notice_number} · {euro(notice.total)} · {notice.protocol_reference ? `prot. ${notice.protocol_reference}` : "senza protocollo"}</p>
        </div>
        <div className="flex items-center gap-2">
          {warned && <span role="alert" className="text-sm text-amber-800">Testo non salvato: premi di nuovo per abbandonarlo.</span>}
          <button type="button" className="btn-secondary" disabled={!onNext || draft.command.busy} onClick={() => leave(() => onNext?.())}>Avviso successivo</button>
          <button type="button" className="btn-primary" autoFocus onClick={() => leave(onClose)}>Chiudi</button>
        </div>
      </header>
      <PecExtras row={row} current={message} busy={draft.command.busy} onMain={() => leave(() => draft.open(notice, row))} onExtra={(extra) => leave(() => draft.openExtra(notice, extra))} />
      {message
        ? <PecComposer key={`${message.id}:${message.version}`} token={token} notice={notice} message={message} extra={currentExtra(row, message)} draft={draft} onDirty={setDirty} onSent={onSent} />
        : <PecStart notice={notice} blocker={row?.blocker ?? null} draft={draft} />}
    </div>
  </div>;
}

/** Before the message exists: the protocol, or a new attempt after an error. */
function PecStart({ notice, blocker, draft }: { notice: ScarichiNotice; blocker: string | null; draft: PecDraft }) {
  const { command } = draft;
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    draft.register(notice, String(new FormData(event.currentTarget).get("reference")).trim());
  };
  return <div className="space-y-4 overflow-auto p-5">
    <ErrorNote error={command.error} />
    {command.busy && <p role="status" className="text-sm">Preparazione della PEC...</p>}
    {!notice.protocol_reference && <form aria-label="Protocollo" className="max-w-xl space-y-3" onSubmit={submit}>
      <p className="text-sm text-slate-600">Prima di scrivere la PEC serve il protocollo dell&apos;avviso. Prendilo dal protocollo del Consorzio e scrivilo qui: GAIA lo riporta nel messaggio.</p>
      <label className="block text-sm">Protocollo (numero e data)<input name="reference" required maxLength={160} className="form-control w-full" /></label>
      <button type="submit" className="btn-primary" disabled={command.busy}>Registra e scrivi la PEC</button>
    </form>}
    {blocker && <p role="status" className="text-sm text-amber-800">PEC principale: {blocker}.</p>}
    {notice.protocol_reference && !blocker && !command.busy && <button type="button" className="btn-primary" onClick={() => draft.write(notice)}>Scrivi la PEC</button>}
  </div>;
}

type ComposerProps = { token: string; notice: ScarichiNotice; message: Communication; extra?: ExtraDispatch; draft: PecDraft; onDirty: (dirty: boolean) => void; onSent: () => void };

function PecComposer({ token, notice, message, extra, draft, onDirty, onSent }: ComposerProps) {
  const composer = useComposer({ token, message, canEdit: true, onChange: draft.setMessage });
  const command = useCommand(onSent);
  const { form, editable, dirty, status } = composer;
  const busy = status.busy || command.busy || draft.command.busy;
  useEffect(() => onDirty(dirty), [dirty, onDirty]);
  return <div className="flex min-h-0 flex-1 flex-col overflow-auto lg:flex-row lg:overflow-hidden">
    <div className="min-w-0 flex-1 bg-[#f4f7f5] p-3 lg:overflow-auto"><ComposerAttachments token={token} message={message} canReview onRender={composer.onRender} /></div>
    <aside aria-label="Messaggio PEC" className="space-y-3 p-4 lg:w-[30rem] lg:overflow-auto">
      <p className="text-sm"><span className="block text-xs text-slate-500">Da</span>{message.sender}</p>
      <p className="break-words text-sm"><span className="block text-xs text-slate-500">A (si cambia in Riparto e dati, Annualità, scheda Invii)</span><strong>{message.recipient}</strong></p>
      <fieldset disabled={!editable || busy} className="space-y-3">
        <label className="block text-sm">Oggetto<input className="mt-1 w-full rounded-lg border p-2" maxLength={250} value={form.subject} onChange={(event) => composer.change("subject", event.target.value)} /></label>
        <MessageBodyEditor value={form.body} subject={form.subject} rows={14} onChange={(body) => composer.change("body", body)} />
      </fieldset>
      <ErrorNote error={status.error || command.error || draft.command.error} />
      {editable
        ? <PecActions notice={notice} message={message} extra={extra} draft={draft} composer={composer} busy={busy} command={command} token={token} />
        : <p role="status" className="text-sm"><DispatchStatus channel={message.channel} state={message.state} /> Puoi passare all&apos;avviso successivo: le ricevute arrivano da sole.</p>}
      <Link className="block text-sm underline" href={messagePath(message.id)}>Apri la pagina completa con storico e ricevute</Link>
    </aside>
  </div>;
}

/** What travels with the notice: the PECs prepared from now on put every other file in one ZIP. */
function enclosed(message: Communication): string {
  const files = message.attachments.length - 1;
  if (files === 0) return "nessun altro allegato";
  return message.packaging === "pdf_zip_v1" ? `l'archivio ZIP con ${files} allegati` : `${files} allegati`;
}

type ActionsProps = { token: string; notice: ScarichiNotice; message: Communication; extra?: ExtraDispatch; draft: PecDraft; composer: ReturnType<typeof useComposer>; busy: boolean; command: Command };

function PecActions({ token, notice, message, extra, draft, composer, busy, command }: ActionsProps) {
  const [asking, setAsking] = useState(false);
  const { dirty, ready, form } = composer;
  const send = () => void command.run(async () => {
    // The files are the ones just shown: keeping the same list does not open them again.
    const approved = message.state === "approved" ? message : { ...await submitCommand(token, message, "approve", form), attachments: message.attachments };
    draft.setMessage(approved);
    draft.setMessage(await submitCommand(token, approved, "dispatch", form));
  });
  if (asking) return <div role="group" aria-label="Conferma invio" className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm">
    <p>La PEC con l&apos;avviso n. {notice.notice_number} e {enclosed(message)} parte subito per <strong>{message.recipient}</strong>{whom(message, extra)}. Dopo l&apos;invio non si può fermare.</p>
    <div className="flex gap-2">
      <button type="button" className="btn-primary" disabled={busy || !ready} onClick={send}>Sì, invia la PEC</button>
      <button type="button" className="btn-secondary" disabled={busy} onClick={() => setAsking(false)}>No, torna al testo</button>
    </div>
  </div>;
  return <>
    <div className="flex flex-wrap gap-2">
      <button type="button" className="btn-secondary" disabled={busy || !dirty || !form.subject.trim() || !form.body.trim()} onClick={() => void composer.action("save")}>Salva le modifiche</button>
      <button type="button" className="btn-primary" disabled={busy || !ready} onClick={() => setAsking(true)}>Invia PEC</button>
      <button type="button" className="btn-secondary" disabled={busy} onClick={() => draft.restart(notice, message)}>Riparti dal messaggio comune</button>
    </div>
    {dirty && <p className="text-sm text-amber-800">Salva le modifiche prima di inviare: valgono solo per questo contribuente.</p>}
    {!dirty && !ready && <p role="status" className="text-sm text-slate-600">GAIA sta aprendo tutti i documenti: «Invia PEC» si attiva quando sono stati mostrati tutti. Se uno dà errore, chiudi e riapri la finestra.</p>}
  </>;
}
