"use client";

import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { request } from "@/lib/api";
import { DraftApproval, type Draft } from "./cumulative-notice-approval";
import { ACTIVE_OVERLAP, DuplicateNotices } from "./duplicate-notices";
import { HolderLink, needsHolder } from "./holder-link";
import { NOTICE_FIELD, NOTICE_PANEL, NoticeError, NoticePanel, noticeMoney } from "./notice-edit-ui";
import { NoticeRoleOptions, type NoticeRole } from "./notice-role-options";
import { NoticeRecipientPicker, type NoticeRecipient } from "./notice-recipient-picker";
import { CUMULATIVE_API, NoticeSourcePicker, cumulativeHeaders, type NoticeSource, type NoticeSourcePosition } from "./notice-source-picker";

type Qualification = NoticeRole | "";

export function CumulativeNoticeEditor({ token, itemId }: { token: string; itemId: string }) {
  const [selected, setSelected] = useState<NoticeSource[]>([]);
  const [draft, setDraft] = useState<Draft>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    request<NoticeSource>(`${CUMULATIVE_API}/avvisi/${itemId}`, { headers: cumulativeHeaders(token), signal: controller.signal })
      .then(source => setSelected([source]))
      .catch((failure: Error) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [itemId, token, attempt]);
  if (error) return <>
    <NoticeError>{error}</NoticeError>
    {error.includes(ACTIVE_OVERLAP) && <DuplicateNotices token={token} itemId={itemId} onCancelled={() => setAttempt(value => value + 1)} />}
    {needsHolder(error) && <HolderLink token={token} itemId={itemId} onLinked={() => setAttempt(value => value + 1)} />}
  </>;
  if (!selected.length) return <p role="status" className={NOTICE_PANEL}>Caricamento delle posizioni…</p>;
  return <>
    <CumulativeSelection token={token} selected={selected} hidden={Boolean(draft)} onChange={setSelected} onDraft={setDraft} />
    {draft && <DraftApproval token={token} draft={draft} onBack={() => setDraft(undefined)} />}
  </>;
}

function CumulativeSelection({ token, selected, hidden, onChange, onDraft }: {
  token: string;
  selected: NoticeSource[];
  hidden: boolean;
  onChange: (value: NoticeSource[]) => void;
  onDraft: (value: Draft) => void;
}) {
  const [includeSurcharges, setIncludeSurcharges] = useState(true);
  return <section hidden={hidden} aria-label="Avviso cumulativo">
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_19rem]">
      <div className="grid min-w-0 gap-5">
        <NoticeSourcePicker token={token} selected={selected} onChange={onChange} />
        <CumulativeRecipients token={token} sources={selected} includeSurcharges={includeSurcharges} onDraft={onDraft} />
      </div>
      <CumulativeSubtotal sources={selected} includeSurcharges={includeSurcharges} onIncludeSurcharges={setIncludeSurcharges} />
    </div>
  </section>;
}

/** Residual of a position in cents; without surcharges the backend leaves out surcharge and interest. */
export function positionCents(position: NoticeSourcePosition, includeSurcharges: boolean): number {
  const saldo = Math.round(Number(position.saldo_amount) * 100);
  if (includeSurcharges) return saldo;
  const waived = Math.round((Number(position.surcharge_amount ?? 0) + Number(position.interest_amount ?? 0)) * 100);
  return Math.max(saldo - waived, 0);
}

function CumulativeSubtotal({ sources, includeSurcharges, onIncludeSurcharges }: {
  sources: NoticeSource[];
  includeSurcharges: boolean;
  onIncludeSurcharges: (value: boolean) => void;
}) {
  const positions = sources.flatMap(source => source.positions);
  const cents = positions.reduce((total, position) => total + positionCents(position, includeSurcharges), 0);
  return <aside aria-label="Riepilogo cumulativo" className="order-first rounded-2xl border border-[#dce4dc] bg-[#edf4ec] p-5 xl:sticky xl:top-28 xl:order-none">
    <h3 className="text-base font-semibold text-[#213d33]">Riepilogo cumulativo</h3>
    <dl className="mt-4 grid gap-2 text-sm text-slate-700">
      <div className="flex justify-between gap-3"><dt>Avvisi inclusi</dt><dd className="font-semibold tabular-nums">{sources.length}</dd></div>
      <div className="flex justify-between gap-3"><dt>Posizioni</dt><dd className="font-semibold tabular-nums">{positions.length}</dd></div>
      <div className="border-t border-[#d1ded1] pt-3">
        <dt>Residui selezionati</dt>
        <dd className="mt-1 text-2xl font-semibold tabular-nums text-[#213d33]" aria-live="polite">{noticeMoney(cents / 100)}</dd>
      </div>
    </dl>
    <label className="mt-4 flex items-start gap-2 border-t border-[#d1ded1] pt-3 text-sm text-slate-800">
      <input type="checkbox" className="mt-0.5" checked={includeSurcharges} onChange={event => onIncludeSurcharges(event.target.checked)} />
      <span>Includi maggiorazioni e interessi</span>
    </label>
    {!includeSurcharges && <p className="mt-1 text-xs leading-relaxed text-amber-800">Il cumulativo chiede i soli tributi: il pagamento salda comunque le posizioni originali.</p>}
    <p className="mt-3 text-xs leading-relaxed text-slate-700">Il totale con le spese di notifica sarà visibile nelle anteprime.</p>
  </aside>;
}

function nextStep(sourceCount: number, recipientCount: number, complete: boolean) {
  if (sourceCount < 2) return "Aggiungi almeno un altro avviso.";
  if (!recipientCount) return "Seleziona almeno un destinatario in Utenze.";
  if (!complete) return "Indica tutte le qualifiche prima di proseguire.";
  return "Lascia il numero vuoto per l’assegnazione automatica.";
}

function CumulativeRecipients({ token, sources, includeSurcharges, onDraft }: {
  token: string;
  sources: NoticeSource[];
  includeSurcharges: boolean;
  onDraft: (value: Draft) => void;
}) {
  const [recipients, setRecipients] = useState<NoticeRecipient[]>([]);
  const [roles, setRoles] = useState<Record<string, Qualification>>({});
  const [noticeNumber, setNoticeNumber] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const originals = [...new Map(sources.map(source => [source.subject_id, source])).values()];
  const command = recipients.map(person => ({ subject_id: person.id, roles: Object.fromEntries(originals.map(source => [source.subject_id, roles[`${person.id}:${source.subject_id}`]])) }));
  const complete = command.every(person => Object.values(person.roles).every(Boolean));

  function addRecipient(value: NoticeRecipient) {
    setRecipients(current => current.some(person => person.id === value.id) ? current : [...current, value]);
  }

  function updateRole(key: string, role: Qualification) {
    setRoles(current => ({ ...current, [key]: role }));
  }

  function removeRecipient(id: string) {
    setRecipients(current => current.filter(value => value.id !== id));
  }

  async function prepare() {
    setError("");
    setBusy(true);
    try {
      onDraft(await request<Draft>(CUMULATIVE_API, { method: "POST", headers: cumulativeHeaders(token), body: JSON.stringify({ sources: sources.map(source => source.id), recipients: command, notice_number: noticeNumber, include_surcharges: includeSurcharges }) }));
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }

  return <NoticePanel title="Destinatari del cumulativo">
    <p className="text-sm text-slate-600">Ogni destinatario riceve una copia con lo stesso importo e riferimento di pagamento.</p>
    {recipients.length < 12 && <NoticeRecipientPicker token={token} selectedIds={recipients.map(person => person.id)} onSelect={addRecipient} />}
    {recipients.map(person => <RecipientQualifications key={person.id} person={person} originals={originals} roles={roles} busy={busy}
      onRole={updateRole} onRemove={removeRecipient} />)}
    {error && <NoticeError>{error}</NoticeError>}
    <PrepareNotice disabled={busy || sources.length < 2 || !recipients.length || !complete} busy={busy}
      hint={nextStep(sources.length, recipients.length, complete)} number={noticeNumber} onNumber={setNoticeNumber} onPrepare={prepare} />
  </NoticePanel>;
}

function PrepareNotice({ busy, disabled, hint, number, onNumber, onPrepare }: {
  busy: boolean;
  disabled: boolean;
  hint: string;
  number: string | null;
  onNumber: (value: string | null) => void;
  onPrepare: () => Promise<void>;
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void onPrepare();
  }

  function changeNumber(event: ChangeEvent<HTMLInputElement>) {
    onNumber(event.target.value || null);
  }

  return <form className="grid gap-3 border-t border-[#e3e9e3] pt-4" onSubmit={submit}>
    <div className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
      <label className="grid gap-1.5 text-sm font-medium">Numero del nuovo avviso
        <input className={NOTICE_FIELD} name="notice_number" inputMode="numeric" pattern="[0-9]*[1-9][0-9]*" maxLength={15}
          title="Da 1 a 15 cifre, con almeno una cifra diversa da zero" placeholder="Assegnazione automatica"
          value={number ?? ""} onChange={changeNumber} disabled={busy} />
      </label>
      <button className="btn-primary" disabled={disabled}>Prepara anteprime del cumulativo</button>
    </div>
    <p className="text-sm text-slate-600" aria-live="polite">{hint}</p>
  </form>;
}

function RecipientQualifications({ person, originals, roles, busy, onRole, onRemove }: {
  person: NoticeRecipient;
  originals: NoticeSource[];
  roles: Record<string, Qualification>;
  busy: boolean;
  onRole: (key: string, value: Qualification) => void;
  onRemove: (id: string) => void;
}) {
  return <fieldset disabled={busy} className="grid min-w-0 gap-3 rounded-xl border border-[#dce4dc] bg-[#f7f9f6] px-4 pb-4">
    <legend className="max-w-full break-words px-1 font-semibold text-[#213d33]">{person.display_name}</legend>
    {originals.map(source => {
      const key = `${person.id}:${source.subject_id}`;
      return <QualificationField key={key} roleKey={key} source={source} value={roles[key] ?? ""} onChange={onRole} />;
    })}
    <button type="button" className="btn-secondary justify-self-start" aria-label={`Rimuovi ${person.display_name}`} onClick={() => onRemove(person.id)}>Rimuovi</button>
  </fieldset>;
}

function QualificationField({ roleKey, source, value, onChange }: {
  roleKey: string;
  source: NoticeSource;
  value: Qualification;
  onChange: (key: string, value: Qualification) => void;
}) {
  function chooseQualification(event: ChangeEvent<HTMLSelectElement>) {
    onChange(roleKey, event.target.value as Qualification);
  }

  return <label className="grid items-center gap-2 text-sm font-medium sm:grid-cols-[minmax(0,1fr)_minmax(0,12rem)]">
    <span className="break-words">Qualifica per {source.name} <span className="font-normal text-slate-600">({source.tax_code})</span></span>
    <select className={NOTICE_FIELD} value={value} onChange={chooseQualification}>
      <option value="">Scegli qualifica</option>
      <NoticeRoleOptions />
    </select>
  </label>;
}
