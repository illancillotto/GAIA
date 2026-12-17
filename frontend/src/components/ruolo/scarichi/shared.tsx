"use client";

import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";

import { readScarichi } from "@/lib/ruolo-scarichi-api";

/** canUseUtenze: the Utenze module, needed to choose the holder of a taxpayer's notices. */
export type Access = { token: string; canManage: boolean; canApprove: boolean; canUseUtenze?: boolean };

const STATUS: Record<string, string> = {
  calculated: "Calcolato", approved: "Approvato", superseded: "Superato", draft: "Bozza", final: "Definitivo",
  cancelled: "Annullato", staged: "In anteprima", confirmed: "Confermata", rolled_back: "Ripristinata",
};

export function statusLabel(status: string): string {
  return STATUS[status] ?? status;
}

export function euro(value: string | null): string {
  return value === null ? "—" : Number(value).toLocaleString("it-IT", { style: "currency", currency: "EUR", useGrouping: true });
}

export function squareMetres(value: string): string {
  return `${Number(value).toLocaleString("it-IT", { useGrouping: true })} mq`;
}

export function message(error: unknown): string {
  return error instanceof Error ? error.message : "Operazione non riuscita";
}

/** Loads one resource again whenever its path or the revision changes. */
export function useResource<T>(token: string, path: string, revision: number) {
  const [state, setState] = useState<{ path: string; data: T | null; error: string | null }>({ path, data: null, error: null });
  useEffect(() => {
    let active = true;
    readScarichi<T>(token, path).then(
      (data) => active && setState({ path, data, error: null }),
      (error: unknown) => active && setState({ path, data: null, error: message(error) }),
    );
    return () => { active = false; };
  }, [token, path, revision]);
  return state.path === path ? state : { path, data: null, error: null };
}

/** Runs one command at a time and refreshes the page data when it succeeds. */
export function useCommand(onDone: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      onDone();
    } catch (failure) {
      setError(message(failure));
    } finally {
      setBusy(false);
    }
  }, [onDone]);
  return { busy, error, run };
}

export type Command = ReturnType<typeof useCommand>;

export function ErrorNote({ error }: { error: string | null }) {
  return error ? <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p> : null;
}

export function Card({ title, children }: { title: string; children: ReactNode }) {
  return <section aria-label={title} className="space-y-4 rounded-[28px] border border-[#d8dfd3] bg-white p-5 shadow-panel">
    <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
    {children}
  </section>;
}

export function Table({ head, children }: { head: ReactNode[]; children: ReactNode }) {
  return <div className="max-h-[60vh] overflow-auto"><table className="data-table table-scroll">
    <thead><tr>{head.map((cell, index) => <th key={index} scope="col">{cell}</th>)}</tr></thead>
    <tbody>{children}</tbody>
  </table></div>;
}

export type FieldSpec = { name: string; label: string; value?: string | null; required?: boolean };

/** Plain form: empty optional fields are sent as null so that they can be cleared. */
export function FieldsForm({ label, fields, busy, onSubmit }: {
  label: string; fields: FieldSpec[]; busy: boolean; onSubmit: (values: Record<string, string | null>) => void;
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    onSubmit(Object.fromEntries(fields.map(({ name }) => [name, String(data.get(name)).trim() || null])));
  }
  return <form aria-label={label} onSubmit={submit} className="grid gap-3 md:grid-cols-2">
    {fields.map(({ name, label: text, value, required }) => <label key={name} className="text-sm text-slate-700">
      {text}
      <input name={name} defaultValue={value ?? ""} required={required} className="form-control" />
    </label>)}
    <div className="md:col-span-2"><button type="submit" className="btn-primary" disabled={busy}>{label}</button></div>
  </form>;
}

export const day = (value: string) => new Date(value).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" });

/** Sensitive command: nothing happens until the operator writes why. */
export function ReasonButton({ label, busy, onConfirm, prompt = "Motivazione", look = "btn-secondary" }: { label: string; look?: "btn-primary" | "btn-secondary" | "btn-danger"; busy: boolean; onConfirm: (reason: string) => void; prompt?: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  if (!open) return <button type="button" className={look} disabled={busy} onClick={() => setOpen(true)}>{label}</button>;
  return <span className="inline-flex flex-wrap items-center gap-2">
    <input aria-label={`${prompt}: ${label}`} placeholder={prompt} value={reason} onChange={(event) => setReason(event.target.value)} className="form-control w-56" />
    <button type="button" className="btn-primary" disabled={busy || !reason.trim()} onClick={() => { onConfirm(reason.trim()); setOpen(false); setReason(""); }}>Conferma {label.toLowerCase()}</button>
    <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>Chiudi</button>
  </span>;
}
