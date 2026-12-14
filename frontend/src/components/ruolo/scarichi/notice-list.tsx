"use client";

import { useState } from "react";

import { downloadScarichi, sendScarichi } from "@/lib/ruolo-scarichi-api";
import type { ScarichiNotice } from "@/types/ruolo-scarichi";
import { noticePdfName } from "./filenames";
import { NoticeHolder } from "./holder";
import { CheckBadges } from "./notice-checks";
import { NoticeNumberCell, RecipientCopyAction } from "./notice-copy-row";
import { DeliveryDetails, FrozenAttachments, sendable, type Dispatch } from "./notice-dispatch";
import { NoticeZip } from "./notice-zip";
import { ReviewedList } from "./reviewed-list";
import { euro, ReasonButton, statusLabel, type Access, type Command } from "./shared";

type RowProps = { notice: ScarichiNotice; access: Access; revision: number; command: Command; dispatch: Dispatch | null; onPreview: () => void; shared: Set<string> };

export function NoticeList({ items, ...row }: { items: ScarichiNotice[] } & Omit<RowProps, "notice" | "onPreview" | "shared">) {
  return <ReviewedList token={row.access.token} canApprove={row.access.canApprove} items={items}
    head={[row.access.canApprove ? "Sel." : "", "Avviso", "Contribuente", "Da controllare", "Anni", "Totale", "Stato", "Allegati", "Azioni"]}
    row={(notice, shared, onPreview) => <NoticeRow key={notice.id} notice={notice} shared={shared} onPreview={onPreview} {...row} />} />;
}

function NoticeRow({ notice, access, revision, command, dispatch, onPreview, shared }: RowProps) {
  const [delivery, setDelivery] = useState(false);
  return <tr>
    <td>{dispatch && sendable(notice) && <input type="checkbox" aria-label={`Seleziona ${notice.notice_number ?? notice.tax_code} per raccomandata`} checked={dispatch.selected.includes(notice.id)} onChange={() => dispatch.toggle(notice.id)} />}</td>
    <NoticeNumberCell notice={notice} />
    <td>{notice.name}<br /><small>{notice.tax_code}</small><NoticeHolder name={notice.recipient_name} qualification={notice.qualification} /></td>
    <td><CheckBadges notice={notice} shared={shared} /></td>
    <td>{notice.positions.map((position) => position.year).join(", ")}</td>
    <td>{euro(notice.total)}</td>
    <td>{statusLabel(notice.status)}<small className="block">{notice.protocol_reference ?? notice.cancel_reason}</small></td>
    <td><FrozenAttachments token={access.token} items={notice.attachments} command={command} /></td>
    <td><NoticeActions notice={notice} access={access} command={command} dispatch={dispatch} onPreview={onPreview} delivery={delivery} onDelivery={() => setDelivery(!delivery)} />
      {delivery && <DeliveryDetails token={access.token} id={notice.id} revision={revision} />}
      <RecipientCopyAction notice={notice} access={access} command={command} /></td>
  </tr>;
}

function NoticeActions({ notice, access, command, dispatch, onPreview, delivery, onDelivery }: Omit<RowProps, "revision" | "shared"> & { delivery: boolean; onDelivery: () => void }) {
  const send = (method: "POST" | "PUT", verb: string, body: unknown) => void command.run(() => sendScarichi(access.token, method, `/notices/${notice.id}/${verb}`, body));
  return <div className="flex flex-wrap gap-2">
    <button type="button" className="btn-primary" onClick={onPreview}>Anteprima</button>
    <button type="button" className="btn-secondary" disabled={command.busy} onClick={() => void command.run(() => downloadScarichi(access.token, `/notices/${notice.id}/pdf`, noticePdfName(notice)))}>PDF</button>
    {notice.status !== "cancelled" && <NoticeZip token={access.token} notice={notice} label="Scarica pratica" />}
    {access.canApprove && notice.status === "draft" && <ReasonButton label="Rendi definitivo" busy={command.busy} onConfirm={(reason) => send("POST", "finalize", { reason })} />}
    {access.canApprove && notice.status === "final" && <ReasonButton label="Registra protocollo" prompt="Numero e data" busy={command.busy} onConfirm={(reference) => send("PUT", "protocol", { reference })} />}
    {dispatch && sendable(notice) && <button type="button" className="btn-secondary" disabled={command.busy} onClick={() => dispatch.preparePec(notice)}>Prepara PEC</button>}
    {notice.protocol_reference && <button type="button" className="btn-secondary" aria-expanded={delivery} onClick={onDelivery}>Consegna</button>}
    {access.canApprove && notice.status !== "cancelled" && <ReasonButton label="Annulla avviso" busy={command.busy} onConfirm={(reason) => send("POST", "cancel", { reason })} />}
  </div>;
}
