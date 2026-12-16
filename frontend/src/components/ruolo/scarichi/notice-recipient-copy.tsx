"use client";

import { useEffect, useState } from "react";

import { NoticeRecipientPicker, type NoticeRecipient } from "@/components/ruolo/notice-recipient/notice-recipient-picker";
import { NOTICE_ROLES, NoticeRoleOptions, type NoticeRole } from "@/components/ruolo/notice-recipient/notice-role-options";
import { getApiBaseUrl } from "@/lib/api";
import { readScarichi, sendScarichi } from "@/lib/ruolo-scarichi-api";
import type { ScarichiCopySource } from "@/types/ruolo-scarichi";
import { message } from "./shared";

const PUBLIC: Record<string, string> = { comune: "un Comune", ente: "un altro ente" };

type Preview = { url: string; sha256: string };
type Saved = { notice_id: string; original_poste_pending: boolean };
type Props = { token: string; noticeId: string; onSaved: () => void; onClose: () => void };
type Choice = { subject_id?: string; role: NoticeRole; confirm_category: boolean };

/** The PDF of the copy and the fingerprint the save must repeat. */
export async function loadCopyPreview(token: string, path: string, body: Choice): Promise<Preview> {
  const response = await fetch(`${getApiBaseUrl()}/ruolo/scarichi${path}/anteprima`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  if (!response.ok) {
    const failure = await response.json().catch(() => ({}));
    throw new Error(typeof failure.detail === "string" ? failure.detail : "Anteprima PDF non disponibile.");
  }
  const sha256 = response.headers.get("X-Notice-SHA256");
  if (!sha256) throw new Error("Impossibile verificare il PDF generato.");
  return { url: URL.createObjectURL(await response.blob()), sha256 };
}

/** «Modifica destinatario» of a final notice: a copy for an heir, a coobligor or a new holder. */
export function NoticeRecipientCopy({ token, noticeId, onSaved, onClose }: Props) {
  const path = `/notices/${noticeId}/modifica`;
  const [source, setSource] = useState<ScarichiCopySource>();
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    readScarichi<ScarichiCopySource>(token, path).then(
      (value) => active && setSource(value),
      (failure: unknown) => active && setError(message(failure)),
    );
    return () => { active = false; };
  }, [token, path, revision]);
  if (error) return <p role="alert" className="text-sm text-rose-800">{error}</p>;
  if (!source) return <p role="status" className="text-sm text-slate-600">Caricamento avviso…</p>;
  return <section aria-label={`Modifica destinatario dell'avviso ${source.number}`} className="mt-2 space-y-3 rounded-xl border border-[#d8dfd3] p-3">
    <SourceHeader source={source} />
    <CopyForm key={revision} token={token} path={path} source={source}
      onSaved={onSaved} onNext={() => setRevision(revision + 1)} onClose={onClose} />
  </section>;
}

function SourceHeader({ source }: { source: ScarichiCopySource }) {
  const live = source.copies.filter((copy) => copy.status !== "cancelled");
  return <header className="space-y-1 text-sm">
    <h3 className="font-semibold text-slate-900">Modifica destinatario · avviso {source.number}</h3>
    <p>Intestatario: {source.name} ({source.tax_code}). La copia porta numero, importi e allegati dell&apos;avviso e un proprio protocollo.</p>
    {live.length > 0 && <ul aria-label="Copie già emesse" className="list-disc pl-5">
      {live.map((copy) => <li key={copy.id}>{NOTICE_ROLES[copy.recipient_role]}: {copy.recipient_name} ({copy.recipient_tax_code})</li>)}
    </ul>}
  </header>;
}

type FormProps = { token: string; path: string; source: ScarichiCopySource; onSaved: () => void; onNext: () => void; onClose: () => void };

function CopyForm({ token, path, source, onSaved, onNext, onClose }: FormProps) {
  const [recipient, setRecipient] = useState<NoticeRecipient>();
  const [role, setRole] = useState<NoticeRole>("heir");
  const [confirmed, setConfirmed] = useState(false);
  const [preview, setPreview] = useState<Preview>();
  const [saved, setSaved] = useState<Saved>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);
  const publicBody = source.category ? PUBLIC[source.category] : undefined;
  const first = !source.replaced_at;

  function change(update: () => void) {
    update();
    setPreview(undefined);
    setError("");
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (failure) {
      setError(message(failure));
    } finally {
      setBusy(false);
    }
  }

  const choice = (): Choice => ({ subject_id: recipient?.id, role, confirm_category: confirmed });
  const showPreview = () => run(async () => setPreview(await loadCopyPreview(token, path, choice())));
  const save = (digest: string) => run(async () => {
    setSaved(await sendScarichi<Saved>(token, "POST", path, { ...choice(), sha256: digest }));
    onSaved();
  });

  if (saved) return <SavedCopy saved={saved} onNext={onNext} onClose={onClose} />;
  return <div className="space-y-3">
    {recipient
      ? <p className="text-sm"><strong>{recipient.display_name}</strong> {recipient.codice_fiscale ?? recipient.partita_iva} <button type="button" className="underline" disabled={busy} onClick={() => change(() => setRecipient(undefined))}>Cambia destinatario</button></p>
      : <NoticeRecipientPicker token={token} onSelect={(value) => change(() => setRecipient(value))} />}
    <label className="block text-xs">Qualifica
      <select className="form-control w-56" value={role} disabled={busy} onChange={(event) => change(() => setRole(event.target.value as NoticeRole))}><NoticeRoleOptions /></select>
    </label>
    {publicBody && <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={confirmed} onChange={(event) => change(() => setConfirmed(event.target.checked))} />Confermo: il contribuente è {publicBody}, non un privato</label>}
    {error && <p role="alert" className="text-sm text-rose-800">{error}</p>}
    <div className="flex flex-wrap gap-2">
      <button type="button" className="btn-primary" disabled={busy || !recipient || Boolean(publicBody && !confirmed)} onClick={() => void showPreview()}>Genera anteprima</button>
      <button type="button" className="btn-secondary" onClick={onClose}>Chiudi</button>
    </div>
    {preview && <CopyPreview preview={preview} first={first} busy={busy} onSave={() => void save(preview.sha256)} />}
  </div>;
}

function CopyPreview({ preview, first, busy, onSave }: { preview: Preview; first: boolean; busy: boolean; onSave: () => void }) {
  return <div className="space-y-2">
    <iframe title="Anteprima PDF della copia" src={preview.url} className="h-[60vh] w-full rounded-lg border" />
    <p className="text-xs text-slate-600">{first
      ? "Il salvataggio ritira l'avviso originale da PEC e raccomandata: le bozze non partite sono annullate, gli invii già fatti restano nello storico."
      : "L'avviso originale è già sostituito dalle copie: si aggiunge un destinatario."}</p>
    <button type="button" className="btn-primary" disabled={busy} onClick={onSave}>{first ? "Salva copia e ritira originale" : "Salva copia"}</button>
  </div>;
}

function SavedCopy({ saved, onNext, onClose }: { saved: Saved; onNext: () => void; onClose: () => void }) {
  return <div className="space-y-2">
    <p role="status" className="text-sm">{saved.original_poste_pending
      ? "Copia salvata. La raccomandata dell'originale si sta eliminando su Posta Online: la copia parte dopo."
      : "Copia salvata. Registra il protocollo della copia per inviarla."}</p>
    <div className="flex gap-2">
      <button type="button" className="btn-secondary" onClick={onNext}>Aggiungi un destinatario</button>
      <button type="button" className="btn-secondary" onClick={onClose}>Chiudi</button>
    </div>
  </div>;
}
