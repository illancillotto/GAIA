"use client";

import Link from "next/link";
import { useState } from "react";

import type { DispatchOverview, DispatchRow, ScarichiNotice } from "@/types/ruolo-scarichi";
import { CheckBadges } from "./notice-checks";
import { messagePath } from "./notice-dispatch";
import { AllNoticesZip, NoticeZip } from "./notice-zip";
import { PecDialog } from "./pec-dialog";
import { extrasSummary, extrasToWrite, pecStatus } from "./pec-status";
import { PecTestSection } from "./pec-test-section";
import { ReviewedList } from "./reviewed-list";
import { ErrorNote, euro, useResource, type Access } from "./shared";
import { usePecDraft } from "./use-pec-draft";

type Props = { access: Access; notices: ScarichiNotice[]; revision: number; onChange: () => void; back: () => void };

/** Last step: one PEC at a time, read and confirmed by a person. There is no «send all». */
export function SendStep({ access, notices, revision, onChange, back }: Props) {
  const [opened, setOpened] = useState<string | null>(null);
  const { data, error } = useResource<DispatchOverview>(access.token, "/dispatch", revision);
  const draft = usePecDraft(access.token, onChange);
  const finals = notices.filter((notice) => notice.status === "final").sort((a, b) => a.name.localeCompare(b.name, "it"));
  const rows = new Map(data?.items.map((row) => [row.notice_id, row]));
  const statusOf = (notice: ScarichiNotice) => pecStatus(notice, rows.get(notice.id));
  const write = (notice: ScarichiNotice) => { setOpened(notice.id); draft.open(notice, rows.get(notice.id)); };
  const at = finals.findIndex((notice) => notice.id === opened);
  const next = [...finals.slice(at + 1), ...finals.slice(0, Math.max(at, 0))].find((notice) => statusOf(notice).writable);

  return <div className="space-y-4">
    <h2 className="text-lg font-semibold">L&apos;invio degli avvisi</h2>
    <p className="text-sm text-slate-600">«Scrivi PEC» apre il messaggio già compilato con l&apos;avviso e gli allegati: lo controlli, lo correggi se serve e lo invii. Chi non ha la PEC riceve la raccomandata, che si prepara dalla scheda Avvisi.</p>
    <ErrorNote error={error} />
    {data && !data.message_saved && <p role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm">Manca il messaggio PEC: leggilo e salvalo nel passaggio 2, scheda «Messaggio PEC».</p>}
    {!access.canApprove && <p className="text-sm text-amber-800">Per scrivere e inviare le PEC serve il permesso di approvazione sugli scarichi.</p>}
    {access.canApprove && finals.length > 0 && <PecTestSection token={access.token} notices={finals.filter((notice) => !notice.replaced_at)} />}
    {data && <>
      <p className="text-sm font-medium">Avvisi inviati: {finals.filter((notice) => statusOf(notice).sent).length} di {finals.length}</p>
      <ReviewedList token={access.token} canApprove={access.canApprove} items={finals} head={["Contribuente", "Avviso", "Da controllare", "Totale", "Invio", ""]} row={(notice, shared, onPreview) =>
        <SendRow key={notice.id} token={access.token} notice={notice} shared={shared} row={rows.get(notice.id)} onPreview={onPreview} onWrite={access.canApprove && data.message_saved ? () => write(notice) : null} />} />
    </>}
    <div className="flex flex-wrap gap-2">
      <button type="button" className="btn-secondary" onClick={back}>Indietro</button>
      <button type="button" className="btn-secondary" onClick={onChange}>Aggiorna lo stato</button>
      {finals.length > 0 && <AllNoticesZip token={access.token} notices={finals} />}
    </div>
    {at >= 0 && <PecDialog key={finals[at].id} token={access.token} notice={finals[at]} row={rows.get(finals[at].id)} draft={draft} onNext={next ? () => write(next) : null} onClose={() => setOpened(null)} onSent={onChange} />}
  </div>;
}

function SendRow({ token, notice, shared, row, onPreview, onWrite }: { token: string; notice: ScarichiNotice; shared: Set<string>; row?: DispatchRow; onPreview: () => void; onWrite: (() => void) | null }) {
  const status = pecStatus(notice, row);
  const extras = extrasSummary(row);
  return <tr>
    <td>{notice.name}<small className="block">{notice.tax_code}</small></td>
    <td>{notice.notice_number}<small className="block">{notice.protocol_reference ? `prot. ${notice.protocol_reference}` : "senza protocollo"}</small></td>
    <td><CheckBadges notice={notice} shared={shared} /></td>
    <td>{euro(notice.total)}</td>
    <td><span className={`rounded-full px-2 py-0.5 text-xs font-medium ${status.tone}`}>{status.label}</span>{status.detail && <small className="block">{status.detail}</small>}{extras && <small className="block">{extras}</small>}</td>
    <td className="space-x-2 whitespace-nowrap">
      <button type="button" className="btn-secondary" onClick={onPreview}>Anteprima</button>
      <NoticeZip token={token} notice={notice} />
      {(status.writable || extrasToWrite(row) > 0) && onWrite && <button type="button" className="btn-primary" onClick={onWrite}>Scrivi PEC</button>}
      {row?.message && !status.writable && <Link className="underline" href={messagePath(row.message.id)}>Ricevute</Link>}
    </td>
  </tr>;
}
