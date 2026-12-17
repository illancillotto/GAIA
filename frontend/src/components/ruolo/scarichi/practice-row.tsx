"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";

import { downloadScarichi, sendScarichi } from "@/lib/ruolo-scarichi-api";
import type { ScarichiNotice } from "@/types/ruolo-scarichi";
import { noticePdfName } from "./filenames";
import { NoticeHolder } from "./holder";
import { CheckBadges } from "./notice-checks";
import { CopyBadge, RecipientCopyAction } from "./notice-copy-row";
import { DeliveryDetails, FrozenAttachments, messagePath, POSTE_PATH, sendable } from "./notice-dispatch";
import { NoticeZip } from "./notice-zip";
import { extrasSummary, extrasToWrite } from "./pec-status";
import type { Place, Practice } from "./practice";
import { euro, ReasonButton, type Access, type Command } from "./shared";

export const HEADS: Record<Place, string[]> = {
  todo: ["Contribuente", "Anni e totale", "Da controllare", "Che cosa manca", ""],
  sent: ["Contribuente", "Anni e totale", "Inviata a", "Esito", ""],
  archive: ["Contribuente", "Anni e totale", "Protocollo", "Stato", ""],
};

/** What a row can ask to the page; «write» is null when the PEC cannot be written by this user, or yet. */
export type RowActions = { write: ((practice: Practice) => void) | null; mail: (notice: ScarichiNotice) => void; confirm: () => void; fix: (year: number) => void };
export type RowProps = { practice: Practice; shared: Set<string>; access: Access; revision: number; command: Command; mailing: string[]; actions: RowActions; onPreview: () => void };

/** One practice: what it is, what is missing or how it ended, and one button. The rest is under «Altro». */
export function PracticeRow(props: RowProps) {
  const [open, setOpen] = useState(false);
  const { practice, shared, onPreview } = props;
  const { notice, row, status } = practice;
  const extras = extrasSummary(row);
  return <>
    <tr>
      <td><button type="button" className="text-left font-semibold underline-offset-2 hover:underline" title="Apri l'anteprima dell'avviso" onClick={onPreview}>{notice.name}</button>
        <small className="block">{notice.tax_code}{notice.notice_number && ` · avviso n. ${notice.notice_number}`}</small>
        <NoticeHolder name={notice.recipient_name} qualification={notice.qualification} /><CopyBadge notice={notice} /></td>
      <td><small className="block">{notice.positions.map((position) => position.year).join(", ")}</small>{euro(notice.total)}</td>
      <td><Middle practice={practice} shared={shared} /></td>
      <td><span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${status.tone}`}>{status.label}</span>
        {status.detail && <small className="block max-w-xs">{status.detail}</small>}{extras && <small className="block">{extras}</small>}</td>
      <td><div className="flex flex-wrap items-center justify-end gap-2">
        <NextStep {...props} />
        <button type="button" className="btn-secondary" aria-expanded={open} aria-label={`Altro: ${notice.name}`} onClick={() => setOpen(!open)}>{open ? "Chiudi" : "Altro"}</button>
      </div></td>
    </tr>
    {open && <tr className="bg-slate-50"><td colSpan={5}><More {...props} /></td></tr>}
  </>;
}

const day = (value: string) => new Date(value).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" });

/** The third column: the points to check before sending, or where the notice went and when. */
function Middle({ practice, shared }: { practice: Practice; shared: Set<string> }) {
  const { notice, row, place, group } = practice;
  if (place === "archive") return notice.protocol_reference ?? "—";
  if (place === "todo" || !row) return <CheckBadges notice={notice} shared={shared} />;
  const mailed = group === "mailed";
  const sentAt = mailed ? row.poste_sent_at : row.message?.sent_at;
  return <><span className="break-all">{mailed ? "Raccomandata" : row.message?.recipient}</span>
    {mailed && row.poste_tracking && <small className="block">n. {row.poste_tracking}</small>}
    {sentAt && <small className="block">{day(sentAt)}</small>}</>;
}

const Receipts = ({ id }: { id: string }) => <Link className="btn-secondary" href={messagePath(id)}>Ricevute</Link>;

/** The one button of the row. */
function NextStep({ practice, access, command, mailing, actions }: RowProps) {
  const { notice, row, group, place } = practice;
  if (place === "archive") return null;
  const primary = (label: string, onClick: () => void) => <button type="button" className="btn-primary" disabled={command.busy} onClick={onClick}>{label}</button>;
  if (group === "lot") return <Link className="btn-primary" href={POSTE_PATH}>Apri Posta Online</Link>;
  const approver: Partial<Record<Practice["group"], () => ReactNode>> = {
    confirm: () => primary("Controlla e conferma", actions.confirm),
    protocol: () => <ReasonButton look="btn-primary" label="Registra protocollo" prompt="Numero e data" busy={command.busy} onConfirm={(reference) => void command.run(() => sendScarichi(access.token, "PUT", `/notices/${notice.id}/protocol`, { reference }))} />,
    write: () => actions.write && primary("Scrivi PEC", () => actions.write?.(practice)),
    extra: () => actions.write && primary("Scrivi PEC", () => actions.write?.(practice)),
    post: () => primary(mailing.includes(notice.id) ? "Togli dalle raccomandate" : "Prepara raccomandata", () => actions.mail(notice)),
    fix: () => primary("Correggi indirizzo", () => actions.fix(Math.max(...notice.positions.map((position) => position.year)))),
  };
  const next = access.canApprove ? approver[group]?.() : null;
  return next ?? (row?.message && practice.status.sent ? <Receipts id={row.message.id} /> : null);
}

/** Everything else on the practice: documents, corrections and the history of the sending. */
function More(props: RowProps) {
  const { practice, access, revision, command, onPreview } = props;
  const { notice, row } = practice;
  const download = () => void command.run(() => downloadScarichi(access.token, `/notices/${notice.id}/pdf`, noticePdfName(notice)));
  return <div role="region" aria-label={`Altro su ${notice.name}`} className="space-y-3 p-2 text-sm">
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className="btn-secondary" onClick={onPreview}>Anteprima</button>
      <button type="button" className="btn-secondary" disabled={command.busy} onClick={download}>PDF</button>
      {notice.status !== "cancelled" && <NoticeZip token={access.token} notice={notice} label="Scarica pratica" />}
      {access.canApprove && <Corrections {...props} />}
    </div>
    <RecipientCopyAction notice={notice} access={access} command={command} />
    <dl className="grid gap-3 md:grid-cols-3">
      <div><dt className="text-xs text-slate-500">Protocollo</dt><dd>{notice.protocol_reference ?? "—"}</dd></div>
      <div><dt className="text-xs text-slate-500">Allegati</dt><dd><FrozenAttachments token={access.token} items={notice.attachments} command={command} /></dd></div>
      {notice.protocol_reference && <div><dt className="text-xs text-slate-500">Invii</dt><dd><DeliveryDetails token={access.token} id={notice.id} revision={revision} /></dd></div>}
    </dl>
    {row?.message?.unverified && <p className="text-xs text-slate-600">L&apos;esito viene dalla ricevuta del gestore: GAIA non ne ha ancora verificato la firma.</p>}
  </div>;
}

/** Approver's commands that are not the next step of the practice. */
function Corrections({ practice, access, command, mailing, actions }: RowProps) {
  const { notice, row, group } = practice;
  const send = (method: "POST" | "PUT", verb: string, body: unknown) => void command.run(() => sendScarichi(access.token, method, `/notices/${notice.id}/${verb}`, body));
  return <>
    {notice.status === "draft" && <ReasonButton label="Rendi definitivo" busy={command.busy} onConfirm={(reason) => send("POST", "finalize", { reason })} />}
    {notice.status === "final" && group !== "protocol" && <ReasonButton label="Cambia protocollo" prompt="Numero e data" busy={command.busy} onConfirm={(reference) => send("PUT", "protocol", { reference })} />}
    {group === "post" && extrasToWrite(row) > 0 && actions.write && <button type="button" className="btn-secondary" onClick={() => actions.write?.(practice)}>Scrivi l&apos;altra PEC</button>}
    {sendable(notice) && group !== "post" && <button type="button" className="btn-secondary" disabled={command.busy} onClick={() => actions.mail(notice)}>{mailing.includes(notice.id) ? "Togli dalle raccomandate" : "Prepara raccomandata"}</button>}
    {notice.status !== "cancelled" && <ReasonButton label="Annulla avviso" busy={command.busy} onConfirm={(reason) => send("POST", "cancel", { reason })} />}
  </>;
}
