"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { RuoloModulePage } from "@/components/ruolo/module-page";
import { getApiBaseUrl, request } from "@/lib/api";
import { useSessionBootstrap } from "@/lib/use-session-bootstrap";
import { CumulativeNoticeEditor } from "./cumulative-notice-editor";
import { NOTICE_FIELD, NOTICE_PANEL, NoticeChannelLinks, NoticeError, NoticePanel } from "./notice-edit-ui";
import { NoticeRoleOptions, type NoticeRole } from "./notice-role-options";
import { NoticeRecipientPicker, type NoticeRecipient } from "./notice-recipient-picker";

type Source = { number: string; name: string };
type Preview = { url: string; sha256: string };
type SaveResult = { item_id: string; original_poste_pending: boolean };

const WORKSPACE = "/ruolo/tributi/solleciti";

export function EditNoticePage({ itemId }: { itemId: string }) {
  const { token } = useSessionBootstrap();
  return <RuoloModulePage title="Modifica avviso" description="Scegli il destinatario e la qualifica da riportare sull’avviso." requiredSection="ruolo.tributi.manage_status">
    <Link className="btn-secondary" href={WORKSPACE}>Torna ai solleciti</Link>
    {token && <NoticeEdit key={`${itemId}:${token}`} token={token} itemId={itemId} />}
  </RuoloModulePage>;
}

function NoticeEdit({ token, itemId }: { token: string; itemId: string }) {
  const path = `/ruolo/tributi/solleciti/items/${itemId}/modifica`;
  const [source, setSource] = useState<Source>();
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    request<Source>(path, { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal })
      .then(setSource)
      .catch((failure: Error) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [path, token]);

  if (error) return <NoticeError>{error}</NoticeError>;
  if (!source) return <p role="status" className={NOTICE_PANEL}>Caricamento avviso…</p>;
  return <NoticeEditMode token={token} itemId={itemId} path={path} source={source} />;
}

function NoticeModeSelector({ source, cumulative, onChange }: { source: Source; cumulative: boolean; onChange: (value: boolean) => void }) {
  return <>
    <header className={NOTICE_PANEL}>
      <p className="text-sm text-slate-600">Avviso di partenza</p>
      <h2 className="mt-1 break-words text-xl font-semibold text-[#213d33]">Avviso {source.number}</h2>
      <p className="mt-1 break-words text-sm text-slate-700">Intestatario originale · {source.name}</p>
    </header>
    <div role="group" aria-label="Tipo di modifica" className="grid gap-2 sm:grid-cols-2">
      <button type="button" className="btn-secondary justify-start aria-pressed:border-[#315447] aria-pressed:bg-[#edf4ec]"
        aria-pressed={!cumulative} onClick={() => onChange(false)}>Copia singola</button>
      <button type="button" className="btn-secondary justify-start aria-pressed:border-[#315447] aria-pressed:bg-[#edf4ec]"
        aria-pressed={cumulative} onClick={() => onChange(true)}>Avviso cumulativo</button>
    </div>
  </>;
}

function NoticeEditMode({ token, itemId, path, source }: { token: string; itemId: string; path: string; source: Source }) {
  const [cumulative, setCumulative] = useState(false);
  return <section className="mt-4 grid min-w-0 max-w-7xl gap-5">
    <NoticeModeSelector source={source} cumulative={cumulative} onChange={setCumulative} />
    {cumulative ? <CumulativeNoticeEditor token={token} itemId={itemId} /> : <CopyEditor token={token} path={path} source={source} />}
  </section>;
}

function CopyEditor({ token, path, source }: { token: string; path: string; source: Source }) {
  const [recipient, setRecipient] = useState<NoticeRecipient>();
  const [role, setRole] = useState<NoticeRole>("heir");
  const [preview, setPreview] = useState<Preview>();
  const [saved, setSaved] = useState<SaveResult>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);

  function selectRecipient(value?: NoticeRecipient) {
    setRecipient(value);
    setPreview(undefined);
    setError("");
  }

  async function submit(confirm: boolean) {
    setError("");
    setBusy(true);
    const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
    const body = { subject_id: recipient?.id, role };
    try {
      if (confirm && preview) {
        const result = await request<SaveResult>(path, { method: "POST", headers, body: JSON.stringify({ ...body, sha256: preview.sha256 }) });
        setSaved(result);
      } else {
        setPreview(await loadPreview(path, headers, body));
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Operazione non riuscita.");
    } finally {
      setBusy(false);
    }
  }

  if (saved) return <SavedCopy number={source.number} pendingPoste={saved.original_poste_pending} onNext={() => { selectRecipient(); setSaved(undefined); }} />;
  return <>
    <NoticePanel title="Destinatario della copia">
      {recipient ? <SelectedCopyRecipient recipient={recipient} busy={busy} onChange={() => selectRecipient()} /> : <NoticeRecipientPicker token={token} onSelect={selectRecipient} />}
      <label className="grid max-w-xs gap-1.5 text-sm font-medium">Qualifica
        <select className={NOTICE_FIELD} value={role} disabled={busy} onChange={(event) => { setRole(event.target.value as NoticeRole); setPreview(undefined); setError(""); }}>
          <NoticeRoleOptions />
        </select>
      </label>
      {error && <NoticeError>{error}</NoticeError>}
      <div className="flex flex-wrap items-center gap-3 border-t border-[#e3e9e3] pt-4">
        <button type="button" className="btn-primary" disabled={busy || !recipient} onClick={() => void submit(false)}>Genera anteprima</button>
        {busy && <p role="status" className="text-sm text-slate-600">Elaborazione del documento…</p>}
      </div>
    </NoticePanel>
    {preview && <CopyPreview url={preview.url} busy={busy} onSave={() => void submit(true)} />}
  </>;
}

function SelectedCopyRecipient({ recipient, busy, onChange }: { recipient: NoticeRecipient; busy: boolean; onChange: () => void }) {
  return <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#edf4ec] px-4 py-3">
    <div className="min-w-0 break-words">
      <strong className="block text-[#213d33]">{recipient.display_name}</strong>
      <span className="text-sm text-slate-700">{recipient.codice_fiscale ?? recipient.partita_iva}</span>
    </div>
    <button type="button" className="btn-secondary" disabled={busy} onClick={onChange}>Cambia destinatario</button>
  </div>;
}

function CopyPreview({ url, busy, onSave }: { url: string; busy: boolean; onSave: () => void }) {
  return <NoticePanel title="Verifica copia">
    <iframe title="Anteprima PDF della copia" src={url} className="h-[65vh] w-full rounded-lg border" />
    <div><a className="btn-secondary" href={url} target="_blank" rel="noreferrer">Apri anteprima PDF</a></div>
    <p className="text-sm text-slate-600">Il salvataggio ritira l’originale dalle code di invio. PDF e ricevute degli invii effettuati restano nello storico.</p>
    <div><button type="button" className="btn-primary" disabled={busy} onClick={onSave}>Salva copia e ritira originale</button></div>
  </NoticePanel>;
}

function SavedCopy({ number, pendingPoste, onNext }: { number: string; pendingPoste: boolean; onNext: () => void }) {
  return <NoticePanel title="Copia salvata">
    <p role="status">{pendingPoste ? "Copia salvata. La rimozione della bozza originale su Poste è in corso." : "Copia salvata. Apri il canale di invio per prepararla."}</p>
    <NoticeChannelLinks number={number}>
      <button type="button" className="btn-secondary" onClick={onNext}>Aggiungi un destinatario</button>
    </NoticeChannelLinks>
  </NoticePanel>;
}


async function loadPreview(path: string, headers: HeadersInit, body: { subject_id?: string; role: NoticeRole }): Promise<Preview> {
  const response = await fetch(`${getApiBaseUrl()}${path}/anteprima`, { method: "POST", headers, body: JSON.stringify(body), cache: "no-store" });
  if (!response.ok) {
    const failure = await response.json().catch(() => ({}));
    throw new Error(typeof failure.detail === "string" ? failure.detail : "Anteprima PDF non disponibile.");
  }
  const sha256 = response.headers.get("X-Notice-SHA256");
  if (!sha256) throw new Error("Impossibile verificare il PDF generato.");
  return { url: URL.createObjectURL(await response.blob()), sha256 };
}
