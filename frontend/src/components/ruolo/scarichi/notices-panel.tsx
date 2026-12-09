"use client";

import { downloadScarichi, sendScarichi } from "@/lib/ruolo-scarichi-api";
import type { ScarichiNotice } from "@/types/ruolo-scarichi";
import { Card, ErrorNote, euro, ReasonButton, statusLabel, Table, useCommand, useResource, type Access } from "./shared";

const ARCHIVE_LIMIT = 300;

export function NoticesPanel({ access, revision, onChange }: { access: Access; revision: number; onChange: () => void }) {
  const command = useCommand(onChange);
  const { data, error } = useResource<{ items: ScarichiNotice[] }>(access.token, "/notices", revision);
  const active = (data?.items ?? []).filter((notice) => notice.status !== "cancelled").map((notice) => notice.id).slice(0, ARCHIVE_LIMIT);
  const send = (method: "POST" | "PUT", id: string, verb: string, body: unknown) => void command.run(() => sendScarichi(access.token, method, `/notices/${id}/${verb}`, body));
  return <Card title="Avvisi">
    <ErrorNote error={command.error ?? error} />
    <p className="text-sm text-slate-600">«Definitivo» congela il documento. Il protocollo si registra qui dopo averlo ottenuto: GAIA non invia nulla.</p>
    <button type="button" className="btn-secondary" disabled={command.busy || active.length === 0} onClick={() => void command.run(() => downloadScarichi(access.token, "/notices/archive", "avvisi_scarichi.zip", active))}>Scarica ZIP ({active.length})</button>
    {data && <Table head={["Contribuente", "Anni", "Totale", "Stato", "Azioni"]}>
      {data.items.map((notice) => <tr key={notice.id}>
        <td>{notice.name}<br /><small>{notice.tax_code}</small></td>
        <td>{notice.positions.map((position) => position.year).join(", ")}</td>
        <td>{euro(notice.total)}</td>
        <td>{statusLabel(notice.status)}<small className="block">{notice.protocol_reference ?? notice.cancel_reason}</small></td>
        <td><div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary" disabled={command.busy} onClick={() => void command.run(() => downloadScarichi(access.token, `/notices/${notice.id}/pdf`, `scarichi_${notice.tax_code}.pdf`))}>PDF</button>
          {access.canApprove && notice.status === "draft" && <ReasonButton label="Rendi definitivo" busy={command.busy} onConfirm={(reason) => send("POST", notice.id, "finalize", { reason })} />}
          {access.canApprove && notice.status === "final" && <ReasonButton label="Registra protocollo" prompt="Numero e data" busy={command.busy} onConfirm={(reference) => send("PUT", notice.id, "protocol", { reference })} />}
          {access.canApprove && notice.status !== "cancelled" && <ReasonButton label="Annulla avviso" busy={command.busy} onConfirm={(reason) => send("POST", notice.id, "cancel", { reason })} />}
        </div></td>
      </tr>)}
    </Table>}
  </Card>;
}
