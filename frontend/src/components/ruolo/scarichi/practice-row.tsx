"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";

import { sendScarichi } from "@/lib/ruolo-scarichi-api";
import type { ScarichiNotice } from "@/types/ruolo-scarichi";
import { NoticeHolder } from "./holder";
import { CheckBadges } from "./notice-checks";
import { CopyBadge } from "./notice-copy-row";
import { POSTE_PATH } from "./notice-dispatch";
import { extrasSummary } from "./pec-status";
import type { Place, Practice } from "./practice";
import { PracticePanel } from "./practice-panel";
import { day, euro, ReasonButton, type Access, type Command } from "./shared";

export const HEADS: Record<Place, string[]> = {
  todo: ["Contribuente", "Anni e totale", "Da controllare", "Che cosa manca", ""],
  sent: ["Contribuente", "Anni e totale", "Inviata a", "Esito", ""],
  archive: ["Contribuente", "Anni e totale", "Protocollo", "Stato", ""],
};

/** What a row can ask to the page; «write» is null when the PEC cannot be written by this user, or yet. */
export type RowActions = { write: ((practice: Practice) => void) | null; mail: (notice: ScarichiNotice) => void; receipts: (notice: ScarichiNotice) => void; confirm: () => void; fix: (year: number) => void };
export type RowProps = { practice: Practice; shared: Set<string>; access: Access; revision: number; command: Command; mailing: string[]; actions: RowActions; onPreview: () => void };

/** One practice: what it is, what is missing or how it ended, and one button. The rest is under «Altro». */
export function PracticeRow(props: RowProps) {
  const [open, setOpen] = useState(false);
  const { practice, shared, onPreview } = props;
  const { notice, row, status } = practice;
  const extras = extrasSummary(row);
  return <>
    <tr className={open ? "bg-slate-50" : undefined}>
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
    {open && <tr className="bg-slate-50"><td colSpan={5} className="!pb-5"><PracticePanel {...props} /></td></tr>}
  </>;
}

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
  return next ?? (row?.message && practice.status.sent ? <button type="button" className="btn-secondary" onClick={() => actions.receipts(notice)}>Ricevute</button> : null);
}
