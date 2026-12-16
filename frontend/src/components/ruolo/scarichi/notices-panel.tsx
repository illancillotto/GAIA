"use client";

import { downloadScarichi, sendScarichi } from "@/lib/ruolo-scarichi-api";
import type { ScarichiNotice } from "@/types/ruolo-scarichi";
import { DispatchBar, useDispatch } from "./notice-dispatch";
import { SearchableNoticeList } from "./notice-search";
import { Card, ErrorNote, useCommand, useResource, type Access, type Command } from "./shared";

const ARCHIVE_LIMIT = 300;

export function NoticesPanel({ access, revision, onChange }: { access: Access; revision: number; onChange: () => void }) {
  const command = useCommand(onChange);
  const dispatch = useDispatch(access.token, command);
  const { data, error } = useResource<{ items: ScarichiNotice[] }>(access.token, "/notices", revision);
  const items = data?.items ?? [];
  const active = items.filter((notice) => notice.status !== "cancelled").map((notice) => notice.id);
  return <Card title="Avvisi">
    <ErrorNote error={command.error ?? error} />
    <p className="text-sm text-slate-600">«Definitivo» assegna il numero e congela documento e allegati. Il protocollo si registra qui dopo averlo ottenuto: GAIA non invia nulla.</p>
    <NoticeTools access={access} command={command} active={active} />
    {access.canApprove && <DispatchBar dispatch={dispatch} busy={command.busy} />}
    {data && <SearchableNoticeList items={items} access={access} revision={revision} command={command} dispatch={access.canApprove ? dispatch : null} />}
  </Card>;
}

/** Actions on all the notices at once: the archive download and the redraw of the drafts. */
function NoticeTools({ access, command, active }: { access: Access; command: Command; active: string[] }) {
  const archived = active.slice(0, ARCHIVE_LIMIT);
  return <>
    <button type="button" className="btn-secondary" disabled={command.busy || archived.length === 0} title="Solo i PDF degli avvisi, senza allegati: per la pratica completa usa «Scarica pratica» sulla riga" onClick={() => void command.run(() => downloadScarichi(access.token, "/notices/archive", "avvisi_scarichi.zip", archived))}>Scarica ZIP solo PDF ({archived.length})</button>
    {access.canManage && <button type="button" className="btn-secondary" disabled={command.busy} title="Ridisegna le bozze con la grafica e i testi attuali; gli avvisi definitivi non cambiano" onClick={() => void command.run(() => sendScarichi(access.token, "POST", "/notices/refresh-drafts", {}))}>Aggiorna le bozze</button>}
  </>;
}
