"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { getApiBaseUrl, request } from "@/lib/api";
import { NoticeRecipientPicker, type NoticeRecipient } from "./notice-recipient-picker";

const API = "/ruolo/tributi/solleciti/cumulativi";
const WORKSPACE = "/ruolo/tributi/solleciti";
type Role = "heir" | "coobligor";
type Result = { id: string; number: string; name: string | null; years: number[]; tax_code: string };
type Source = Result & { subject_id: string; positions: { anno_tributario: number; saldo_amount: string; codice_utenza: string | null }[] };
type Draft = { id: string; number: string; total: string; status: string; recipients: { item_id: string; name: string; qualification: string }[] };
type Approval = { url: string };

function headers(token: string) {
  return { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
}

function money(amount: string) {
  return new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" }).format(Number(amount));
}

export function CumulativeNoticeEditor({ token, itemId }: { token: string; itemId: string }) {
  const [selected, setSelected] = useState<Source[]>([]);
  const [draft, setDraft] = useState<Draft>();
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    request<Source>(`${API}/avvisi/${itemId}`, { headers: headers(token), signal: controller.signal })
      .then(source => setSelected([source]))
      .catch((failure: Error) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [itemId, token]);
  if (error) return <p role="alert">{error}</p>;
  if (!selected.length) return <p role="status">Caricamento delle posizioni…</p>;
  return <>
    <section hidden={Boolean(draft)} className="space-y-4" aria-label="Avviso cumulativo">
      <SourcePicker token={token} selected={selected} onChange={setSelected} />
      <RecipientMatrix token={token} sources={selected} onDraft={setDraft} />
    </section>
    {draft && <DraftApproval token={token} draft={draft} onBack={() => setDraft(undefined)} />}
  </>;
}

function SourcePicker({ token, selected, onChange }: { token: string; selected: Source[]; onChange: (value: Source[]) => void }) {
  const [term, setTerm] = useState("");
  const [results, setResults] = useState<Result[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function search(event: FormEvent) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      setResults(await request<Result[]>(`${API}/avvisi?q=${encodeURIComponent(term.trim())}`, { headers: headers(token) }));
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }
  async function add(id: string) {
    setError("");
    setBusy(true);
    try {
      const source = await request<Source>(`${API}/avvisi/${id}`, { headers: headers(token) });
      onChange([...selected, source]);
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }
  return <section className="space-y-3" aria-label="Avvisi da comprendere">
    <h3 className="font-semibold">Avvisi inclusi</h3>
    <ul className="divide-y rounded border p-3">{selected.map((source, index) => <li key={source.id} className="flex justify-between gap-3 py-2">
      <div><strong>{source.number} · {source.name}</strong><ul>{source.positions.map((position, i) => <li key={i}>{position.anno_tributario} · Utenza {position.codice_utenza || "—"} · {money(position.saldo_amount)}</li>)}</ul></div>
      {index > 0 && <button className="btn-secondary" onClick={() => onChange(selected.filter(row => row.id !== source.id))} disabled={busy}>Rimuovi avviso {source.number}</button>}
    </li>)}</ul>
    <form className="flex flex-wrap items-end gap-2" onSubmit={search}>
      <label>Cerca altri avvisi per numero, utenza, nominativo o CF/P.IVA<input className="form-control block" required minLength={2} maxLength={100} value={term} onChange={event => setTerm(event.target.value)} /></label>
      <button className="btn-secondary" disabled={busy}>Cerca avvisi</button>
    </form>
    {error && <p role="alert">{error}</p>}
    <ul className="space-y-2" aria-label="Risultati avvisi">{results.map(row => <li key={row.id}>
      <button className="btn-secondary" onClick={() => void add(row.id)} disabled={busy || selected.length >= 10 || selected.some(source => source.id === row.id)}>
        {row.number} · {row.name} · {row.tax_code} · {row.years.join(", ")}
      </button>
    </li>)}</ul>
  </section>;
}

function RecipientMatrix({ token, sources, onDraft }: { token: string; sources: Source[]; onDraft: (value: Draft) => void }) {
  const [recipients, setRecipients] = useState<NoticeRecipient[]>([]);
  const [roles, setRoles] = useState<Record<string, Role>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const originals = [...new Map(sources.map(source => [source.subject_id, source])).values()];
  const command = recipients.map(person => ({ subject_id: person.id, roles: Object.fromEntries(originals.map(source => [source.subject_id, roles[`${person.id}:${source.subject_id}`]])) }));
  const complete = command.every(person => Object.values(person.roles).every(Boolean));
  async function prepare() {
    setError("");
    setBusy(true);
    try {
      onDraft(await request<Draft>(API, { method: "POST", headers: headers(token), body: JSON.stringify({ sources: sources.map(source => source.id), recipients: command }) }));
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }
  return <section className="space-y-3" aria-label="Destinatari del cumulativo">
    <h3 className="font-semibold">Destinatari di tutte le posizioni</h3>
    <p>Ogni destinatario riceverà lo stesso importo e lo stesso riferimento di pagamento.</p>
    {recipients.length < 12 && <NoticeRecipientPicker token={token} onSelect={value => setRecipients(current => current.some(person => person.id === value.id) ? current : [...current, value])} />}
    {recipients.map(person => <fieldset key={person.id} className="space-y-2 rounded border p-3">
      <legend>{person.display_name}</legend>
      {originals.map(source => {
        const key = `${person.id}:${source.subject_id}`;
        return <label className="block" key={key}>Qualifica per {source.name} ({source.tax_code})
          <select className="form-control ml-2" value={roles[key] ?? ""} onChange={event => setRoles({ ...roles, [key]: event.target.value as Role })}>
            <option value="">Scegli qualifica</option><option value="heir">Erede</option><option value="coobligor">Coobbligato</option>
          </select>
        </label>;
      })}
      <button className="btn-secondary" onClick={() => setRecipients(current => current.filter(value => value.id !== person.id))}>Rimuovi {person.display_name}</button>
    </fieldset>)}
    {error && <p role="alert">{error}</p>}
    <button className="btn-primary" disabled={busy || sources.length < 2 || !recipients.length || !complete} onClick={() => void prepare()}>Prepara anteprime del cumulativo</button>
  </section>;
}

function DraftApproval({ token, draft, onBack }: { token: string; draft: Draft; onBack: () => void }) {
  const [hashes, setHashes] = useState<Record<string, string>>({});
  const [current, setCurrent] = useState<Approval>();
  const [busy, setBusy] = useState(false);
  const [published, setPublished] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => () => { if (current) URL.revokeObjectURL(current.url); }, [current]);
  async function preview(id: string) {
    setError("");
    setBusy(true);
    try {
      const result = await fetch(`${getApiBaseUrl()}${API}/${draft.id}/anteprima/${id}`, { headers: headers(token), cache: "no-store" });
      if (!result.ok) {
        const failure = await result.json().catch(() => ({}));
        throw new Error(typeof failure.detail === "string" ? failure.detail : "Anteprima del cumulativo non disponibile");
      }
      const hash = result.headers.get("X-Notice-SHA256");
      if (!hash) throw new Error("Impossibile verificare il PDF generato.");
      setCurrent({ url: URL.createObjectURL(await result.blob()) });
      setHashes(value => ({ ...value, [id]: hash }));
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }
  async function publish() {
    setError("");
    setBusy(true);
    try {
      await request(`${API}/${draft.id}/pubblica`, { method: "POST", headers: headers(token), body: JSON.stringify({ hashes }) });
      setPublished(true);
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }
  if (published) return <section className="space-y-3"><p role="status">Cumulativo {draft.number} salvato.</p>
    <div className="flex gap-2">{["poste", "pec", "email"].map(channel => <Link key={channel} className="btn-secondary" href={`${WORKSPACE}/${channel}?q=${encodeURIComponent(draft.number)}`}>{channel === "poste" ? "Poste" : channel.toUpperCase()}</Link>)}</div>
  </section>;
  return <section className="space-y-3">
    <h3 className="font-semibold">Cumulativo {draft.number} · {money(draft.total)}</h3>
    <ul className="space-y-2">{draft.recipients.map(person => <li key={person.item_id}>
      <button className="btn-secondary" disabled={busy} onClick={() => void preview(person.item_id)}>{hashes[person.item_id] ? "Riapri" : "Anteprima per"} {person.name}</button> {person.qualification}
    </li>)}</ul>
    {current && <iframe title="Anteprima PDF del cumulativo" src={current.url} className="h-[65vh] w-full rounded border" />}
    {error && <p role="alert">{error}</p>}
    <p>Il salvataggio ritira gli originali dalle code. Le spedizioni già effettuate restano nello storico.</p>
    <div className="flex gap-2"><button className="btn-secondary" disabled={busy} onClick={onBack}>Torna alla selezione</button>
      <button className="btn-primary" disabled={busy || Object.keys(hashes).length !== draft.recipients.length} onClick={() => void publish()}>Salva cumulativo e ritira originali</button></div>
  </section>;
}
