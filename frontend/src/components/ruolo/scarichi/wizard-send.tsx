"use client";

import Link from "next/link";
import { useState } from "react";

import type { DispatchOverview, DispatchRow, ScarichiNotice } from "@/types/ruolo-scarichi";
import { CheckBadges } from "./notice-checks";
import { messagePath } from "./notice-dispatch";
import { AllNoticesZip, NoticeZip } from "./notice-zip";
import { PecDialog } from "./pec-dialog";
import { extrasSummary, extrasToWrite, pecStatus } from "./pec-status";
import { PecMessageEditor } from "./pec-message";
import { PecTestSection } from "./pec-test-section";
import { ReviewedList } from "./reviewed-list";
import { SendSummary, sendGroup, type SendGroup } from "./send-summary";
import { ErrorNote, euro, useResource, type Access } from "./shared";
import { usePecDraft } from "./use-pec-draft";

type Props = { access: Access; notices: ScarichiNotice[]; revision: number; onChange: () => void; onPrepare: () => void; onDrafts: () => void };

/** The sending, apart from the preparation: one PEC at a time, read and confirmed by a person. There is no «send all». */
export function SendStep({ access, notices, revision, onChange, onPrepare, onDrafts }: Props) {
  const { data, error } = useResource<DispatchOverview>(access.token, "/dispatch", revision);
  const [writing, setWriting] = useState(false);
  const finals = notices.filter((notice) => notice.status === "final").sort((a, b) => a.name.localeCompare(b.name, "it"));
  const drafts = notices.filter((notice) => notice.status === "draft").length;

  return <div className="space-y-4">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <h2 className="text-lg font-semibold">L&apos;invio degli avvisi</h2>
      <button type="button" className="btn-secondary" disabled={writing} onClick={onPrepare}>Prepara altri avvisi</button>
    </div>
    {drafts > 0 && <p role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm">
      Bozze ancora da confermare: {drafts}. <button type="button" className="underline" disabled={writing} onClick={onDrafts}>Controlla e conferma</button>
    </p>}
    <p className="text-sm text-slate-600">«Scrivi PEC» apre il messaggio già compilato con l&apos;avviso e gli allegati: lo controlli, lo correggi se serve e lo invii. Chi non ha la PEC riceve la raccomandata, che si prepara dalla scheda Avvisi.</p>
    <ErrorNote error={error} />
    {data && !data.message_saved && <p role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm">Manca il messaggio PEC: apri «Messaggio PEC», leggilo e salvalo.</p>}
    {access.canApprove
      ? <SendTools access={access} notices={finals.filter((notice) => !notice.replaced_at)} onDirty={setWriting} onSaved={onChange} />
      : <p className="text-sm text-amber-800">Per scrivere e inviare le PEC serve il permesso di approvazione sugli scarichi.</p>}
    <SendList access={access} finals={finals} data={data} onChange={onChange} />
    <div className="flex flex-wrap gap-2">
      <button type="button" className="btn-secondary" onClick={onChange}>Aggiorna lo stato</button>
      {finals.length > 0 && <AllNoticesZip token={access.token} notices={finals} />}
    </div>
  </div>;
}

/** The common PEC message and the test PEC: both closed, the list comes first. */
function SendTools({ access, notices, onDirty, onSaved }: { access: Access; notices: ScarichiNotice[]; onDirty: (dirty: boolean) => void; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [dirty, setDirty] = useState(false);
  const mark = (value: boolean) => { setDirty(value); onDirty(value); };
  const close = () => { mark(false); setOpen(false); };
  return <div className="flex flex-wrap items-start gap-2">
    {!open && <button type="button" className="btn-secondary" onClick={() => setOpen(true)}>Messaggio PEC</button>}
    {notices.length > 0 && <PecTestSection token={access.token} notices={notices} />}
    {open && <section aria-label="Messaggio PEC" className="w-full space-y-3 rounded-2xl border border-slate-200 p-4">
      <div className="flex items-start justify-between gap-2">
        <h3 className="font-semibold">Il messaggio PEC comune</h3>
        <button type="button" className="btn-secondary" onClick={close}>{dirty ? "Chiudi senza salvare" : "Chiudi il messaggio"}</button>
      </div>
      <p className="text-sm text-slate-600">Vale per le PEC ancora da scrivere. In una PEC già scritta il testo nuovo entra con «Riparti dal messaggio comune».</p>
      <PecMessageEditor access={access} onDirty={(value) => { mark(value); if (!value) onSaved(); }} />
    </section>}
  </div>;
}

/** The dialog stays open, with what was written, even when a refresh of the list fails. */
function SendList({ access, finals, data, onChange }: { access: Access; finals: ScarichiNotice[]; data: DispatchOverview | null; onChange: () => void }) {
  const [opened, setOpened] = useState<string | null>(null);
  const [group, setGroup] = useState<SendGroup | null>(null);
  const draft = usePecDraft(access.token, onChange);
  const rows = new Map(data?.items.map((row) => [row.notice_id, row]));
  const write = (notice: ScarichiNotice) => { setOpened(notice.id); draft.open(notice, rows.get(notice.id)); };
  const at = finals.findIndex((notice) => notice.id === opened);
  const next = [...finals.slice(at + 1), ...finals.slice(0, Math.max(at, 0))].find((notice) => pecStatus(notice, rows.get(notice.id)).writable);
  const groupOf = (notice: ScarichiNotice) => sendGroup(notice, rows.get(notice.id));
  const kept = finals.filter((notice) => groupOf(notice) === group);
  // Sending the last notice of a group empties it: the whole list comes back.
  const shown = kept.length > 0 ? kept : finals;

  return <>
    {data && <><SendSummary groups={finals.map(groupOf)} value={kept.length > 0 ? group : null} onChange={setGroup} />
    <ReviewedList token={access.token} canApprove={access.canApprove} items={shown} head={["Contribuente", "Avviso", "Da controllare", "Totale", "Invio", ""]} row={(notice, shared, onPreview) =>
      <SendRow key={notice.id} token={access.token} notice={notice} shared={shared} row={rows.get(notice.id)} onPreview={onPreview} onWrite={access.canApprove && data.message_saved ? () => write(notice) : null} />} /></>}
    {at >= 0 && <PecDialog key={finals[at].id} token={access.token} notice={finals[at]} row={rows.get(finals[at].id)} draft={draft} onNext={next ? () => write(next) : null} onClose={() => setOpened(null)} onSent={onChange} />}
  </>;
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
