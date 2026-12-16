"use client";

import { useState } from "react";

import type { ScarichiNotice } from "@/types/ruolo-scarichi";
import { PecPreview } from "./pec-preview";

type Props = { token: string; notices: ScarichiNotice[] };

/** «PEC di prova»: the real PEC of one notice, sent to a colleague instead of the taxpayer. */
export function PecTestSection({ token, notices }: Props) {
  const [chosen, setChosen] = useState("");
  return <section aria-label="PEC di prova" className="space-y-3 rounded-2xl border border-dashed border-amber-400 bg-amber-50/40 p-4">
    <h3 className="font-semibold">PEC di prova per i colleghi</h3>
    <p className="text-sm text-slate-600">Scegli un avviso, controlla la PEC e mandala a un collega: riceve lo stesso messaggio, con gli stessi allegati, e l&apos;oggetto che inizia per «[TEST GAIA – NON È UNA NOTIFICA]». Il contribuente non riceve nulla e l&apos;avviso resta da inviare.</p>
    <label className="block max-w-xl text-sm">Avviso da provare
      <select className="form-control mt-1 w-full" value={chosen} onChange={(event) => setChosen(event.target.value)}>
        <option value="">Scegli un avviso</option>
        {notices.map((notice) => <option key={notice.id} value={notice.id}>{notice.recipient_name ?? notice.name} · {notice.notice_number}</option>)}
      </select>
    </label>
    {notices.some((notice) => notice.id === chosen) && <div className="rounded-xl border border-slate-200 bg-white"><PecPreview key={chosen} token={token} noticeId={chosen} /></div>}
  </section>;
}
