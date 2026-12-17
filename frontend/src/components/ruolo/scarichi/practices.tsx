"use client";

import { useCallback, useState } from "react";

import type { ScarichiNotice } from "@/types/ruolo-scarichi";
import { LotPanel, useLot, type Lot } from "./notice-dispatch";
import { PecDialog } from "./pec-dialog";
import type { Group, Place, Practice } from "./practice";
import { GroupFilter, PlaceTabs, PracticeSearch, searchPractices, type Search } from "./practice-filters";
import { HEADS, PracticeRow, type RowActions } from "./practice-row";
import { PracticeTools } from "./practice-tools";
import { ReceiptsDialog } from "./receipts-dialog";
import { ReviewedList } from "./reviewed-list";
import { ErrorNote, useCommand, type Access, type Command } from "./shared";
import { usePecDraft } from "./use-pec-draft";
import { usePractices } from "./use-practices";

export type PracticeNav = { prepare: () => void; drafts: () => void; data: () => void; fix: (year: number) => void };
type Props = { access: Access; revision: number; onChange: () => void; nav: PracticeNav };

/** The page opens here: the practices still to send, each with its next step, apart from those already sent. */
export function Practices({ access, revision, onChange, nav }: Props) {
  const { practices, messageSaved, error } = usePractices(access.token, revision);
  const [writing, setWriting] = useState(false);
  const command = useCommand(onChange);
  return <section aria-label="Pratiche degli scarichi" className="space-y-4 rounded-[28px] border border-[#d8dfd3] bg-white p-5 shadow-panel">
    <div className="flex flex-wrap justify-end gap-2">
      <button type="button" className="btn-secondary" onClick={onChange}>Aggiorna lo stato</button>
      <button type="button" className="btn-secondary" disabled={writing} onClick={nav.data}>Riparto e dati</button>
      {(access.canManage || access.canApprove) && <button type="button" className="btn-primary" disabled={writing} onClick={nav.prepare}>Prepara nuovi avvisi</button>}
    </div>
    <ErrorNote error={command.error ?? error} />
    {!practices && !error && <p role="status" className="text-sm text-slate-600">Carico le pratiche…</p>}
    {practices && !messageSaved && <p role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm">Manca il messaggio PEC: apri «Strumenti», poi «Messaggio PEC», leggilo e salvalo.</p>}
    {!access.canApprove && <p className="text-sm text-amber-800">Per protocollare, scrivere e inviare serve il permesso di approvazione sugli scarichi.</p>}
    {practices && <>
      <PracticeList access={access} practices={practices} revision={revision} command={command} nav={nav} canWrite={access.canApprove && messageSaved} onChange={onChange} />
      <PracticeTools access={access} notices={practices.map((item) => item.notice)} command={command} onDirty={setWriting} onSaved={onChange} />
    </>}
  </section>;
}

/** The place and the filters: it opens on what is left to send, or on the sent ones when nothing is. */
function usePlace(practices: Practice[]) {
  const [search, setSearch] = useState<Search>({ query: "", year: null });
  const [chosen, setChosen] = useState<Place | null>(null);
  const [group, setGroup] = useState<Group | null>(null);
  const found = searchPractices(practices, search);
  const place = chosen ?? (found.some((item) => item.place === "todo") || !found.some((item) => item.place === "sent") ? "todo" : "sent");
  const items = found.filter((item) => item.place === place);
  const kept = items.filter((item) => item.group === group);
  // Finishing the last practice of a group empties it: the whole list comes back.
  return { search, setSearch, found, place, items, group: kept.length > 0 ? group : null, setGroup, shown: kept.length > 0 ? kept : items, go: (next: Place) => { setChosen(next); setGroup(null); } };
}

type ListProps = Omit<Props, "onChange"> & { practices: Practice[]; command: Command; canWrite: boolean; onChange: () => void };

function PracticeList({ access, practices, revision, command, nav, canWrite, onChange }: ListProps) {
  const view = usePlace(practices);
  const pec = useWriting(access.token, practices, onChange);
  const lot = useLot(access.token, command);
  const [receipts, setReceipts] = useState<ScarichiNotice | null>(null);
  const closeReceipts = useCallback(() => setReceipts(null), []);
  const actions: RowActions = { write: canWrite ? pec.write : null, mail: (notice) => lot.toggle(notice.id), receipts: setReceipts, confirm: nav.drafts, fix: nav.fix };
  const byId = new Map(view.shown.map((item) => [item.notice.id, item]));
  return <>
    <PlaceTabs practices={view.found} value={view.place} onChange={view.go} />
    <PracticeSearch practices={practices} value={view.search} onChange={view.setSearch} shown={view.found.length} />
    <GroupFilter practices={view.items} value={view.group} onChange={view.setGroup} />
    {access.canApprove && <Mailing token={access.token} lot={lot} items={view.items} practices={practices} busy={command.busy} />}
    {view.shown.length === 0
      ? <Nothing view={view} empty={practices.length === 0} />
      : <ReviewedList key={view.place} token={access.token} canApprove={access.canApprove} checks={view.place === "todo"} items={view.shown.map((item) => item.notice)} head={HEADS[view.place]} row={(notice, shared, onPreview) =>
        <PracticeRow key={notice.id} practice={byId.get(notice.id) as Practice} shared={shared} access={access} revision={revision} command={command} mailing={lot.selected} actions={actions} onPreview={onPreview} />} />}
    {pec.dialog}
    {receipts && <ReceiptsDialog token={access.token} notice={receipts} onClose={closeReceipts} />}
  </>;
}

/** An empty list says why, and where the practices searched for are. */
function Nothing({ view, empty }: { view: ReturnType<typeof usePlace>; empty: boolean }) {
  if (empty) return <p className="p-4 text-sm text-slate-600">Non c&apos;è ancora nessun avviso: comincia da «Prepara nuovi avvisi».</p>;
  const other: Place = view.place === "sent" ? "todo" : "sent";
  const elsewhere = view.found.filter((item) => item.place === other).length;
  return <p className="p-4 text-sm text-slate-600">{view.place === "todo" ? "Niente da inviare." : "Nessuna pratica qui."}
    {elsewhere > 0 && <> <button type="button" className="underline" onClick={() => view.go(other)}>{other === "sent" ? "Vedi le inviate" : "Vedi quelle da inviare"} ({elsewhere})</button></>}
  </p>;
}

/** «Scrivi PEC», one payer at a time: the window stays open while its practice moves among the sent ones. */
function useWriting(token: string, practices: Practice[], onChange: () => void) {
  const [opened, setOpened] = useState<string | null>(null);
  const draft = usePecDraft(token, onChange);
  const write = ({ notice, row }: Practice) => { setOpened(notice.id); draft.open(notice, row); };
  const at = practices.findIndex((item) => item.notice.id === opened);
  const current = practices[at];
  const next = [...practices.slice(at + 1), ...practices.slice(0, Math.max(at, 0))].find((item) => item.status.writable);
  const dialog = current && <PecDialog key={current.notice.id} token={token} notice={current.notice} row={current.row} draft={draft} onNext={next ? () => write(next) : null} onClose={() => setOpened(null)} onSent={onChange} />;
  return { write, dialog };
}

/** The registered letters: one from its row, or all those without a PEC together. */
function Mailing({ token, lot, items, practices, busy }: { token: string; lot: Lot; items: Practice[]; practices: Practice[]; busy: boolean }) {
  const post = items.filter((item) => item.group === "post").map((item) => item.notice.id);
  const chosen: ScarichiNotice[] = practices.map((item) => item.notice).filter((notice) => lot.selected.includes(notice.id));
  return <>
    {post.length > 1 && lot.selected.length === 0 && <button type="button" className="btn-secondary" disabled={busy} onClick={() => lot.select(post)}>Prepara tutte le raccomandate ({post.length})</button>}
    <LotPanel token={token} lot={lot} notices={chosen} busy={busy} />
  </>;
}
