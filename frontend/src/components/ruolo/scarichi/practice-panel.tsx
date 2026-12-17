"use client";

import type { ReactNode } from "react";

import { statusLabel as posteLabel } from "@/components/ruolo/poste-dispatch/labels";
import { downloadScarichi, previewScarichi, sendScarichi } from "@/lib/ruolo-scarichi-api";
import type { DeliveryMessage, DispatchRow, NoticeDelivery, ScarichiNotice } from "@/types/ruolo-scarichi";
import { KINDS } from "./attachments-panel";
import { noticePdfName } from "./filenames";
import { RecipientCopyAction } from "./notice-copy-row";
import { availability, sendable } from "./notice-dispatch";
import { NoticeZip } from "./notice-zip";
import { extrasToWrite, hasLeft, messageBadge } from "./pec-status";
import type { RowProps } from "./practice-row";
import { day, ReasonButton, useResource } from "./shared";

/** «Altro»: the documents, the sendings and, apart, the commands that change the notice. */
export function PracticePanel(props: RowProps) {
  const { notice } = props.practice;
  return <div role="region" aria-label={`Altro su ${notice.name}`} className="space-y-3 border-l-4 border-[#1D4E35] pl-4 text-sm max-sm:sticky max-sm:left-4 max-sm:w-[calc(100vw-6rem)]">
    <div className="grid gap-3 lg:grid-cols-2">
      <Box title="Documenti"><Documents {...props} /></Box>
      <Box title="Protocollo e invii">
        <p>{notice.protocol_reference ? <>Protocollo <strong>{notice.protocol_reference}</strong></> : "Non ancora protocollato."}</p>
        {notice.protocol_reference && <Sendings token={props.access.token} notice={notice} row={props.practice.row} revision={props.revision} onReceipts={() => props.actions.receipts(notice)} />}
      </Box>
    </div>
    {props.access.canApprove && notice.status !== "cancelled" && <Box title="Modifiche"><div className="flex flex-wrap items-center gap-2"><Corrections {...props} /></div></Box>}
  </div>;
}

function Box({ title, children }: { title: string; children: ReactNode }) {
  return <section aria-label={title} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
    <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</h3>
    {children}
  </section>;
}

function Documents({ practice, access, command, onPreview }: RowProps) {
  const { notice } = practice;
  const attachments = notice.attachments ?? [];
  const download = () => void command.run(() => downloadScarichi(access.token, `/notices/${notice.id}/pdf`, noticePdfName(notice)));
  return <>
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className="btn-secondary" onClick={onPreview}>Anteprima</button>
      <button type="button" className="btn-secondary" disabled={command.busy} onClick={download}>PDF</button>
      {notice.status !== "cancelled" && <NoticeZip token={access.token} notice={notice} label="Scarica pratica" />}
    </div>
    {attachments.length > 0 && <ul aria-label="Allegati" className="divide-y divide-slate-100 border-t border-slate-100">{attachments.map((item) => <li key={item.id} className="flex items-center justify-between gap-3 py-2">
      <span>{KINDS[item.kind]} <small className="text-slate-500">{item.pages} pag.</small></span>
      <button type="button" className="font-medium text-[#1D4E35] underline-offset-2 hover:underline" aria-label={`Apri ${KINDS[item.kind]}`} disabled={command.busy} onClick={() => void command.run(() => previewScarichi(access.token, `/attachments/${item.id}/pdf`))}>Apri</button>
    </li>)}</ul>}
  </>;
}

type SendingsProps = { token: string; notice: ScarichiNotice; row?: DispatchRow; revision: number; onReceipts: () => void };

/** What was sent, the latest first; the drafts thrown away are only counted, until asked for. */
function Sendings({ token, notice, row, revision, onReceipts }: SendingsProps) {
  const { data, error } = useResource<NoticeDelivery>(token, `/notices/${notice.id}/delivery`, revision);
  if (error) return <p role="alert" className="text-rose-800">{availability(error)}</p>;
  if (!data) return <p role="status">Caricamento degli invii…</p>;
  const messages = [...data.channels.pec, ...data.channels.email].reverse();
  const live = messages.filter((item) => item.outcome !== "cancelled");
  const cancelled = messages.filter((item) => item.outcome === "cancelled");
  const sentAt = new Map([row?.message, ...(row?.extras ?? []).map((extra) => extra.message)].map((item) => [item?.id, item?.sent_at]));
  return <>
    {data.pec.blocker && <p className="text-amber-800">PEC: {data.pec.blocker}</p>}
    {live.length + data.channels.poste.length === 0 && <p className="text-slate-600">Nessun invio preparato.</p>}
    <ul aria-label="Invii" className="space-y-2">
      {live.map((item) => <MessageLine key={item.id} item={item} sentAt={sentAt.get(item.id)} />)}
      {data.channels.poste.map((item) => <li key={item.id}>Raccomandata: {posteLabel(item.status)}{item.tracking_number && ` · n. ${item.tracking_number}`}</li>)}
    </ul>
    {live.some((item) => hasLeft(item.outcome)) && <button type="button" className="btn-secondary" onClick={onReceipts}>Vedi le ricevute</button>}
    {cancelled.length > 0 && <details className="text-slate-600"><summary className="cursor-pointer">Bozze annullate, mai inviate ({cancelled.length})</summary>
      <ul className="mt-2 space-y-1">{cancelled.map((item) => <li key={item.id} className="break-all">{item.recipient}</li>)}</ul>
    </details>}
  </>;
}

function MessageLine({ item, sentAt }: { item: DeliveryMessage; sentAt?: string | null }) {
  const [label, tone] = messageBadge(item.outcome);
  return <li className="flex flex-wrap items-center gap-x-3 gap-y-1">
    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${tone}`}>{label}</span>
    <span className="break-all">{item.recipient}</span>
    {sentAt && <small className="text-slate-500">{day(sentAt)}</small>}
  </li>;
}

/** Approver's commands that are not the next step. A notice that has left can no longer be cancelled. */
function Corrections({ practice, access, command, mailing, actions }: RowProps) {
  const { notice, row, group, status } = practice;
  const send = (method: "POST" | "PUT", verb: string, body: unknown) => void command.run(() => sendScarichi(access.token, method, `/notices/${notice.id}/${verb}`, body));
  return <>
    {notice.status === "draft" && <ReasonButton label="Rendi definitivo" busy={command.busy} onConfirm={(reason) => send("POST", "finalize", { reason })} />}
    {notice.status === "final" && group !== "protocol" && <ReasonButton label="Cambia protocollo" prompt="Numero e data" busy={command.busy} onConfirm={(reference) => send("PUT", "protocol", { reference })} />}
    {group === "post" && extrasToWrite(row) > 0 && actions.write && <button type="button" className="btn-secondary" onClick={() => actions.write?.(practice)}>Scrivi l&apos;altra PEC</button>}
    {sendable(notice) && group !== "post" && <button type="button" className="btn-secondary" disabled={command.busy} onClick={() => actions.mail(notice)}>{mailing.includes(notice.id) ? "Togli dalle raccomandate" : "Prepara raccomandata"}</button>}
    <RecipientCopyAction notice={notice} access={access} command={command} />
    {!status.sent && <ReasonButton label="Annulla avviso" look="btn-danger" busy={command.busy} onConfirm={(reason) => send("POST", "cancel", { reason })} />}
  </>;
}
