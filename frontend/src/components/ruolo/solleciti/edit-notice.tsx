"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { RuoloModulePage } from "@/components/ruolo/module-page";
import { getApiBaseUrl, request } from "@/lib/api";
import { useSessionBootstrap } from "@/lib/use-session-bootstrap";
import { CumulativeNoticeEditor } from "./cumulative-notice-editor";
import { NoticeRecipientPicker, type NoticeRecipient } from "./notice-recipient-picker";

type Source = { number: string; name: string };
type Preview = { url: string; sha256: string };
type SaveResult = { item_id: string; original_poste_pending: boolean };
type Role = "heir" | "coobligor";

const WORKSPACE = "/ruolo/tributi/solleciti";

export function EditNoticePage({ itemId }: { itemId: string }) {
  const { token } = useSessionBootstrap();
  return <RuoloModulePage title="Modifica avviso" description="Prepara una copia per un erede o un coobbligato." requiredSection="ruolo.tributi.manage_status">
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

  if (error) return <p role="alert">{error}</p>;
  if (!source) return <p role="status">Caricamento avviso…</p>;
  return <section className="mt-4 max-w-5xl space-y-4 rounded-2xl border bg-white p-5">
    <header><h2 className="text-xl font-semibold">Avviso {source.number}</h2><p>Intestatario originale · {source.name}</p></header>
    <NoticeEditMode token={token} itemId={itemId} path={path} source={source} />
  </section>;
}

function NoticeEditMode({ token, itemId, path, source }: { token: string; itemId: string; path: string; source: Source }) {
  const [cumulative, setCumulative] = useState(false);
  return <>
    <button className="btn-secondary" onClick={() => setCumulative(!cumulative)}>{cumulative ? "Torna alla copia singola" : "Aggiungi avvisi al cumulativo"}</button>
    {cumulative ? <CumulativeNoticeEditor token={token} itemId={itemId} /> : <CopyEditor token={token} path={path} source={source} />}
  </>;
}

function CopyEditor({ token, path, source }: { token: string; path: string; source: Source }) {
  const [recipient, setRecipient] = useState<NoticeRecipient>();
  const [role, setRole] = useState<Role>("heir");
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
    {recipient ? <div className="flex flex-wrap items-center gap-3">
      <strong>{recipient.display_name}</strong><span>{recipient.codice_fiscale ?? recipient.partita_iva}</span>
      <button className="btn-secondary" disabled={busy} onClick={() => selectRecipient()}>Cambia destinatario</button>
    </div> : <NoticeRecipientPicker token={token} onSelect={selectRecipient} />}
    <label className="block">Qualifica
      <select className="form-control ml-2" value={role} disabled={busy} onChange={(event) => { setRole(event.target.value as Role); setPreview(undefined); setError(""); }}>
        <option value="heir">Erede</option><option value="coobligor">Coobbligato</option>
      </select>
    </label>
    {error && <p role="alert" className="text-rose-800">{error}</p>}
    <button className="btn-secondary" disabled={busy || !recipient} onClick={() => void submit(false)}>Genera anteprima</button>
    {busy && <p role="status">Elaborazione del documento…</p>}
    {preview && <section className="space-y-3" aria-label="Verifica copia">
      <iframe title="Anteprima PDF della copia" src={preview.url} className="h-[65vh] w-full rounded-lg border" />
      <a className="btn-secondary" href={preview.url} target="_blank" rel="noreferrer">Apri anteprima PDF</a>
      <p>Il salvataggio ritira l’originale dalle code di invio. PDF e ricevute degli invii effettuati restano nello storico.</p>
      <button className="btn-primary" disabled={busy} onClick={() => void submit(true)}>Salva copia e ritira originale</button>
    </section>}
  </>;
}

function SavedCopy({ number, pendingPoste, onNext }: { number: string; pendingPoste: boolean; onNext: () => void }) {
  const query = `?q=${encodeURIComponent(number)}`;
  return <section className="space-y-3">
    <p role="status">{pendingPoste ? "Copia salvata. La rimozione della bozza originale su Poste è in corso." : "Copia salvata. Apri il canale di invio per prepararla."}</p>
    <div className="flex flex-wrap gap-2">
      {["poste", "pec", "email"].map((channel) => <Link key={channel} className="btn-secondary" href={`${WORKSPACE}/${channel}${query}`}>{channel === "poste" ? "Poste" : channel.toUpperCase()}</Link>)}
      <button className="btn-secondary" onClick={onNext}>Aggiungi un destinatario</button>
    </div>
  </section>;
}


async function loadPreview(path: string, headers: HeadersInit, body: { subject_id?: string; role: Role }): Promise<Preview> {
  const response = await fetch(`${getApiBaseUrl()}${path}/anteprima`, { method: "POST", headers, body: JSON.stringify(body), cache: "no-store" });
  if (!response.ok) {
    const failure = await response.json().catch(() => ({}));
    throw new Error(typeof failure.detail === "string" ? failure.detail : "Anteprima PDF non disponibile.");
  }
  const sha256 = response.headers.get("X-Notice-SHA256");
  if (!sha256) throw new Error("Impossibile verificare il PDF generato.");
  return { url: URL.createObjectURL(await response.blob()), sha256 };
}
