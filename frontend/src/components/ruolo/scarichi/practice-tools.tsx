"use client";

import { useState } from "react";

import { downloadScarichi, sendScarichi } from "@/lib/ruolo-scarichi-api";
import type { ScarichiNotice } from "@/types/ruolo-scarichi";
import { AllNoticesZip } from "./notice-zip";
import { PecMessageEditor } from "./pec-message";
import { PecTestSection } from "./pec-test-section";
import type { Access, Command } from "./shared";

const ARCHIVE_LIMIT = 300;

type Props = { access: Access; notices: ScarichiNotice[]; command: Command; onDirty: (dirty: boolean) => void; onSaved: () => void };

/** What serves all the practices at once, closed until needed. */
export function PracticeTools({ access, notices, command, onDirty, onSaved }: Props) {
  const active = notices.filter((notice) => notice.status !== "cancelled");
  const finals = active.filter((notice) => notice.status === "final");
  const archived = active.slice(0, ARCHIVE_LIMIT).map((notice) => notice.id);
  return <details className="rounded-2xl border border-slate-200 p-4 text-sm">
    <summary className="cursor-pointer font-medium">Strumenti: messaggio PEC, prova, scarichi</summary>
    <div className="mt-3 space-y-3">
      {access.canApprove && <MessageTools access={access} notices={finals.filter((notice) => !notice.replaced_at)} onDirty={onDirty} onSaved={onSaved} />}
      <div className="flex flex-wrap gap-2">
        {finals.length > 0 && <AllNoticesZip token={access.token} notices={finals} />}
        <button type="button" className="btn-secondary" disabled={command.busy || archived.length === 0} title="Solo i PDF degli avvisi, senza allegati: per la pratica completa usa «Scarica pratica» sotto «Altro»" onClick={() => void command.run(() => downloadScarichi(access.token, "/notices/archive", "avvisi_scarichi.zip", archived))}>Scarica ZIP solo PDF ({archived.length})</button>
        {access.canManage && <button type="button" className="btn-secondary" disabled={command.busy} title="Ridisegna le bozze con la grafica e i testi attuali; gli avvisi definitivi non cambiano" onClick={() => void command.run(() => sendScarichi(access.token, "POST", "/notices/refresh-drafts", {}))}>Aggiorna le bozze</button>}
      </div>
    </div>
  </details>;
}

/** The common PEC message and the test PEC. */
function MessageTools({ access, notices, onDirty, onSaved }: Omit<Props, "command">) {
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
