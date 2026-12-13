"use client";

import { useEffect, useId, useRef, useState } from "react";
import { getApiBaseUrl, request } from "@/lib/api";
import { NOTICE_PANEL, NoticeChannelLinks, NoticeError, NoticePanel, noticeMoney } from "./notice-edit-ui";
import { CUMULATIVE_API, cumulativeHeaders } from "./notice-source-picker";

type DraftRecipient = { item_id: string; name: string; qualification: string };
export type Draft = { id: string; number: string; total: string; status: string; recipients: DraftRecipient[] };
type Approval = { id: string; url: string };

export function DraftApproval({ token, draft, onBack }: { token: string; draft: Draft; onBack: () => void }) {
  const [hashes, setHashes] = useState<Record<string, string>>({});
  const [current, setCurrent] = useState<Approval>();
  const [busy, setBusy] = useState(false);
  const [published, setPublished] = useState(false);
  const [error, setError] = useState("");
  const review = useRef<HTMLDivElement>(null);
  useEffect(() => { review.current?.focus(); }, []);
  useEffect(() => () => { if (current) URL.revokeObjectURL(current.url); }, [current]);
  async function preview(id: string) {
    setError("");
    setBusy(true);
    try {
      const result = await fetch(`${getApiBaseUrl()}${CUMULATIVE_API}/${draft.id}/anteprima/${id}`, { headers: cumulativeHeaders(token), cache: "no-store" });
      if (!result.ok) {
        const failure = await result.json().catch(() => ({}));
        throw new Error(typeof failure.detail === "string" ? failure.detail : "Anteprima del cumulativo non disponibile");
      }
      const hash = result.headers.get("X-Notice-SHA256");
      if (!hash) throw new Error("Impossibile verificare il PDF generato.");
      setCurrent({ id, url: URL.createObjectURL(await result.blob()) });
      setHashes(value => ({ ...value, [id]: hash }));
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }
  async function publish() {
    setError("");
    setBusy(true);
    try {
      await request(`${CUMULATIVE_API}/${draft.id}/pubblica`, { method: "POST", headers: cumulativeHeaders(token), body: JSON.stringify({ hashes }) });
      setPublished(true);
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }
  if (published) return <NoticePanel title="Copie salvate">
    <p role="status">Cumulativo {draft.number} salvato.</p>
    <NoticeChannelLinks number={draft.number} />
  </NoticePanel>;

  const opened = Object.keys(hashes).length;
  return <div ref={review} tabIndex={-1} role="region" aria-label="Anteprime del cumulativo"
    className="grid items-start gap-5 lg:grid-cols-[minmax(17rem,0.65fr)_minmax(0,1.35fr)]">
    <NoticePanel title="Verifica delle copie">
      <div className="rounded-xl bg-[#edf4ec] px-4 py-3">
        <p className="text-sm text-slate-700">Cumulativo {draft.number}</p>
        <p className="mt-1 text-2xl font-semibold tabular-nums text-[#213d33]">{noticeMoney(draft.total)}</p>
      </div>
      <p className="text-sm font-medium text-slate-700" aria-live="polite">Anteprime aperte · {opened} di {draft.recipients.length}</p>
      <ul className="divide-y rounded-xl border border-[#dce4dc]">
        {draft.recipients.map(person => <PreviewRow key={person.item_id} person={person} opened={Boolean(hashes[person.item_id])} active={current?.id === person.item_id} busy={busy} onOpen={id => void preview(id)} />)}
      </ul>
      {error && <NoticeError>{error}</NoticeError>}
      <p className="text-sm leading-relaxed text-slate-600">Salvando il cumulativo, gli originali vengono ritirati dalle code. Le spedizioni già effettuate restano nello storico.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-secondary" disabled={busy} onClick={onBack}>Torna alla selezione</button>
        <button type="button" className="btn-primary" disabled={busy || opened !== draft.recipients.length} onClick={() => void publish()}>Salva cumulativo e ritira originali</button>
      </div>
    </NoticePanel>
    <PreviewDocument current={current} />
  </div>;
}

function PreviewRow({ person, active, opened, busy, onOpen }: { person: DraftRecipient; active: boolean; opened: boolean; busy: boolean; onOpen: (id: string) => void }) {
  const qualificationId = useId();
  const label = `${opened ? "Riapri anteprima per" : "Anteprima per"} ${person.name}`;
  return <li>
    <button type="button" aria-pressed={active} aria-label={label} aria-describedby={qualificationId} disabled={busy}
      className="grid w-full min-w-0 gap-1 break-words px-4 py-3 text-left hover:bg-emerald-50 focus-visible:bg-emerald-50 aria-pressed:bg-[#edf4ec] disabled:opacity-60"
      onClick={() => onOpen(person.item_id)}>
      <span className="font-semibold text-[#213d33]">{label}</span>
      <span id={qualificationId} className="text-sm text-slate-600">{person.qualification}</span>
    </button>
  </li>;
}

function PreviewDocument({ current }: { current: Approval | undefined }) {
  if (!current) return <div className={NOTICE_PANEL}>
    <p className="rounded-xl bg-[#f7f9f6] p-6 text-center text-sm text-slate-600">Apri l’anteprima di un destinatario per controllare avviso e bollettino.</p>
  </div>;
  return <section className={NOTICE_PANEL} aria-label="Documento da verificare">
    <iframe title="Anteprima PDF del cumulativo" src={current.url} className="h-[65vh] w-full rounded-lg border" />
    <a className="btn-secondary mt-3" href={current.url} target="_blank" rel="noreferrer">Apri PDF in una nuova scheda</a>
  </section>;
}
