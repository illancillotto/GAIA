"use client";

import { useState } from "react";

import { downloadScarichi, sendScarichi } from "@/lib/ruolo-scarichi-api";
import type { ScarichiNotice } from "@/types/ruolo-scarichi";
import { DeliveryDetails, DispatchBar, FrozenAttachments, sendable, useDispatch, type Dispatch } from "./notice-dispatch";
import { Card, ErrorNote, euro, ReasonButton, statusLabel, Table, useCommand, useResource, type Access, type Command } from "./shared";

const ARCHIVE_LIMIT = 300;

export function NoticesPanel({ access, revision, onChange }: { access: Access; revision: number; onChange: () => void }) {
  const command = useCommand(onChange);
  const dispatch = useDispatch(access.token, command);
  const { data, error } = useResource<{ items: ScarichiNotice[] }>(access.token, "/notices", revision);
  const active = (data?.items ?? []).filter((notice) => notice.status !== "cancelled").map((notice) => notice.id);
  return <Card title="Avvisi">
    <ErrorNote error={command.error ?? error} />
    <p className="text-sm text-slate-600">«Definitivo» assegna il numero e congela documento e allegati. Il protocollo si registra qui dopo averlo ottenuto: GAIA non invia nulla.</p>
    <NoticeTools access={access} command={command} active={active} />
    {access.canApprove && <DispatchBar dispatch={dispatch} busy={command.busy} />}
    {data && <Table head={[access.canApprove ? "Sel." : "", "Avviso", "Contribuente", "Anni", "Totale", "Stato", "Allegati", "Azioni"]}>
      {data.items.map((notice) => <NoticeRow key={notice.id} notice={notice} access={access} revision={revision} command={command} dispatch={access.canApprove ? dispatch : null} />)}
    </Table>}
  </Card>;
}

/** Actions on all the notices at once: the archive download and the redraw of the drafts. */
function NoticeTools({ access, command, active }: { access: Access; command: Command; active: string[] }) {
  const archived = active.slice(0, ARCHIVE_LIMIT);
  return <>
    <button type="button" className="btn-secondary" disabled={command.busy || archived.length === 0} onClick={() => void command.run(() => downloadScarichi(access.token, "/notices/archive", "avvisi_scarichi.zip", archived))}>Scarica ZIP ({archived.length})</button>
    {access.canManage && <button type="button" className="btn-secondary" disabled={command.busy} title="Ridisegna le bozze con la grafica e i testi attuali; gli avvisi definitivi non cambiano" onClick={() => void command.run(() => sendScarichi(access.token, "POST", "/notices/refresh-drafts", {}))}>Aggiorna le bozze</button>}
  </>;
}

type RowProps = { notice: ScarichiNotice; access: Access; revision: number; command: Command; dispatch: Dispatch | null };

function NoticeRow({ notice, access, revision, command, dispatch }: RowProps) {
  const [delivery, setDelivery] = useState(false);
  return <tr>
    <td>{dispatch && sendable(notice) && <input type="checkbox" aria-label={`Seleziona ${notice.notice_number ?? notice.tax_code} per raccomandata`} checked={dispatch.selected.includes(notice.id)} onChange={() => dispatch.toggle(notice.id)} />}</td>
    <td>{notice.notice_number ?? "—"}</td>
    <td>{notice.name}<br /><small>{notice.tax_code}</small></td>
    <td>{notice.positions.map((position) => position.year).join(", ")}</td>
    <td>{euro(notice.total)}</td>
    <td>{statusLabel(notice.status)}<small className="block">{notice.protocol_reference ?? notice.cancel_reason}</small></td>
    <td><FrozenAttachments token={access.token} items={notice.attachments} command={command} /></td>
    <td><NoticeActions notice={notice} access={access} command={command} dispatch={dispatch} delivery={delivery} onDelivery={() => setDelivery(!delivery)} />
      {delivery && <DeliveryDetails token={access.token} id={notice.id} revision={revision} />}</td>
  </tr>;
}

function NoticeActions({ notice, access, command, dispatch, delivery, onDelivery }: Omit<RowProps, "revision"> & { delivery: boolean; onDelivery: () => void }) {
  const send = (method: "POST" | "PUT", verb: string, body: unknown) => void command.run(() => sendScarichi(access.token, method, `/notices/${notice.id}/${verb}`, body));
  return <div className="flex flex-wrap gap-2">
    <button type="button" className="btn-secondary" disabled={command.busy} onClick={() => void command.run(() => downloadScarichi(access.token, `/notices/${notice.id}/pdf`, `scarichi_${notice.tax_code}.pdf`))}>PDF</button>
    {access.canApprove && notice.status === "draft" && <ReasonButton label="Rendi definitivo" busy={command.busy} onConfirm={(reason) => send("POST", "finalize", { reason })} />}
    {access.canApprove && notice.status === "final" && <ReasonButton label="Registra protocollo" prompt="Numero e data" busy={command.busy} onConfirm={(reference) => send("PUT", "protocol", { reference })} />}
    {dispatch && sendable(notice) && <button type="button" className="btn-secondary" disabled={command.busy} onClick={() => dispatch.preparePec(notice)}>Prepara PEC</button>}
    {notice.protocol_reference && <button type="button" className="btn-secondary" aria-expanded={delivery} onClick={onDelivery}>Consegna</button>}
    {access.canApprove && notice.status !== "cancelled" && <ReasonButton label="Annulla avviso" busy={command.busy} onConfirm={(reason) => send("POST", "cancel", { reason })} />}
  </div>;
}
