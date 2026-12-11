"use client";

import { useCallback, useState } from "react";

import { downloadScarichi, sendScarichi } from "@/lib/ruolo-scarichi-api";
import type { ScarichiNotice } from "@/types/ruolo-scarichi";
import { CheckBadges, CheckFilter, checksOf, sharedCodes } from "./notice-checks";
import { DeliveryDetails, FrozenAttachments, sendable, type Dispatch } from "./notice-dispatch";
import { NoticePreview } from "./notice-preview";
import { euro, ReasonButton, statusLabel, Table, type Access, type Command } from "./shared";

type RowProps = { notice: ScarichiNotice; access: Access; revision: number; command: Command; dispatch: Dispatch | null; onPreview: () => void; shared: Set<string> };

export function NoticeList({ items, ...row }: { items: ScarichiNotice[] } & Omit<RowProps, "notice" | "onPreview" | "shared">) {
  const [filter, setFilter] = useState<string | null>(null);
  const [opened, setOpened] = useState<string | null>(null);
  const close = useCallback(() => setOpened(null), []);
  const kept = items.filter((notice) => checksOf(notice).some((check) => check.code === filter));
  // A refresh may solve the last case of a filter: the whole list comes back.
  const shown = kept.length > 0 ? kept : items;
  const shared = sharedCodes(items);
  return <>
    <CheckFilter notices={items} value={kept.length > 0 ? filter : null} onChange={setFilter} />
    <Table head={[row.access.canApprove ? "Sel." : "", "Avviso", "Contribuente", "Da controllare", "Anni", "Totale", "Stato", "Allegati", "Azioni"]}>
      {shown.map((notice) => <NoticeRow key={notice.id} notice={notice} shared={shared} onPreview={() => setOpened(notice.id)} {...row} />)}
    </Table>
    {opened && shown.some((notice) => notice.id === opened) && <NoticePreview token={row.access.token} notices={shown} id={opened} onSelect={setOpened} onClose={close} />}
  </>;
}

function NoticeRow({ notice, access, revision, command, dispatch, onPreview, shared }: RowProps) {
  const [delivery, setDelivery] = useState(false);
  return <tr>
    <td>{dispatch && sendable(notice) && <input type="checkbox" aria-label={`Seleziona ${notice.notice_number ?? notice.tax_code} per raccomandata`} checked={dispatch.selected.includes(notice.id)} onChange={() => dispatch.toggle(notice.id)} />}</td>
    <td>{notice.notice_number ?? "—"}</td>
    <td>{notice.name}<br /><small>{notice.tax_code}</small></td>
    <td><CheckBadges notice={notice} shared={shared} /></td>
    <td>{notice.positions.map((position) => position.year).join(", ")}</td>
    <td>{euro(notice.total)}</td>
    <td>{statusLabel(notice.status)}<small className="block">{notice.protocol_reference ?? notice.cancel_reason}</small></td>
    <td><FrozenAttachments token={access.token} items={notice.attachments} command={command} /></td>
    <td><NoticeActions notice={notice} access={access} command={command} dispatch={dispatch} onPreview={onPreview} delivery={delivery} onDelivery={() => setDelivery(!delivery)} />
      {delivery && <DeliveryDetails token={access.token} id={notice.id} revision={revision} />}</td>
  </tr>;
}

function NoticeActions({ notice, access, command, dispatch, onPreview, delivery, onDelivery }: Omit<RowProps, "revision" | "shared"> & { delivery: boolean; onDelivery: () => void }) {
  const send = (method: "POST" | "PUT", verb: string, body: unknown) => void command.run(() => sendScarichi(access.token, method, `/notices/${notice.id}/${verb}`, body));
  return <div className="flex flex-wrap gap-2">
    <button type="button" className="btn-primary" onClick={onPreview}>Anteprima</button>
    <button type="button" className="btn-secondary" disabled={command.busy} onClick={() => void command.run(() => downloadScarichi(access.token, `/notices/${notice.id}/pdf`, `scarichi_${notice.tax_code}.pdf`))}>PDF</button>
    {access.canApprove && notice.status === "draft" && <ReasonButton label="Rendi definitivo" busy={command.busy} onConfirm={(reason) => send("POST", "finalize", { reason })} />}
    {access.canApprove && notice.status === "final" && <ReasonButton label="Registra protocollo" prompt="Numero e data" busy={command.busy} onConfirm={(reference) => send("PUT", "protocol", { reference })} />}
    {dispatch && sendable(notice) && <button type="button" className="btn-secondary" disabled={command.busy} onClick={() => dispatch.preparePec(notice)}>Prepara PEC</button>}
    {notice.protocol_reference && <button type="button" className="btn-secondary" aria-expanded={delivery} onClick={onDelivery}>Consegna</button>}
    {access.canApprove && notice.status !== "cancelled" && <ReasonButton label="Annulla avviso" busy={command.busy} onConfirm={(reason) => send("POST", "cancel", { reason })} />}
  </div>;
}
