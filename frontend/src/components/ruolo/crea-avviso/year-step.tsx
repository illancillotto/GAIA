"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

import { sendCreaAvviso } from "@/lib/ruolo-crea-avviso-api";
import type { RateOut, SubjectYearIssue } from "@/types/ruolo-crea-avviso";

import { Card, decimal, ErrorNote, errorMessage, toDecimalInput, type Access } from "./shared";
import { blockingIssues, type YearStatus } from "./use-wizard-data";

export function parseYear(value: string): number | null {
  const year = Number(value);
  return /^\d{4}$/.test(value.trim()) && year >= 1990 && year <= 2200 ? year : null;
}

type Props = { access: Access; anno: number; draftId: string | null; status: YearStatus; onYear: (anno: number) => void; onRatesSaved: () => void };

export function YearStep({ access, anno, draftId, status, onYear, onRatesSaved }: Props) {
  const [text, setText] = useState(String(anno));
  function change(value: string) {
    setText(value);
    const year = parseYear(value);
    if (year !== null) onYear(year);
  }
  return <Card title="Anno tributario">
    <label className="block max-w-xs text-sm text-slate-700">
      Anno
      <input value={text} inputMode="numeric" onChange={(event) => change(event.target.value)} className="form-control" />
    </label>
    {parseYear(text) === null && <p className="text-sm text-amber-700">Indicare un anno tra 1990 e 2200.</p>}
    <CheckResult status={status} draftId={draftId} />
    <RatesBox access={access} anno={anno} status={status} onSaved={onRatesSaved} />
  </Card>;
}

function CheckResult({ status, draftId }: { status: YearStatus; draftId: string | null }) {
  if (status.checkError) return <ErrorNote error={status.checkError} />;
  if (!status.check) return <p role="status" className="text-sm text-slate-600">Verifica in corso...</p>;
  const issues = blockingIssues(status.check, draftId);
  if (status.check.allowed || issues.length === 0) {
    return <p className="text-sm text-emerald-700">Nessun avviso per {status.check.codice_fiscale} nel {status.check.anno_tributario}: si può procedere.</p>;
  }
  return <div role="alert" className="space-y-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
    <p className="font-semibold">Non è possibile creare un altro avviso per questo contribuente nel {status.check.anno_tributario}.</p>
    <ul className="list-disc pl-5">{issues.map((issue, index) => <IssueItem key={index} issue={issue} />)}</ul>
  </div>;
}

function IssueItem({ issue }: { issue: SubjectYearIssue }) {
  return <li>
    {issue.message}
    {issue.avviso_id && <> — <Link className="underline" href={`/ruolo/avvisi/${issue.avviso_id}`}>apri avviso {issue.codice_cnc ?? ""}</Link></>}
  </li>;
}

function RatesBox({ access, anno, status, onSaved }: { access: Access; anno: number; status: YearStatus; onSaved: () => void }) {
  if (status.ratesError) return <ErrorNote error={status.ratesError} />;
  if (!status.ratesLoaded) return null;
  if (status.rate) return <RateSummary rate={status.rate} />;
  return <div className="space-y-3">
    <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">Aliquote del {anno} non configurate: vanno impostate prima del calcolo.</p>
    {access.canAdmin && <RateForm token={access.token} anno={anno} onSaved={onSaved} />}
  </div>;
}

function RateSummary({ rate }: { rate: RateOut }) {
  return <p className="text-sm text-slate-700">
    Aliquote {rate.anno_tributario}: 0648 manutenzione <strong>{decimal(rate.aliquota_0648, 6)}</strong>, 0985 istituzionale <strong>{decimal(rate.aliquota_0985, 6)}</strong>
    {rate.notes ? ` — ${rate.notes}` : ""}
  </p>;
}

function RateForm({ token, anno, onSaved }: { token: string; anno: number; onSaved: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const body = {
      aliquota_0648: toDecimalInput(String(data.get("aliquota_0648"))),
      aliquota_0985: toDecimalInput(String(data.get("aliquota_0985"))),
      notes: String(data.get("notes")).trim() || null,
    };
    setBusy(true);
    setError(null);
    try {
      await sendCreaAvviso<RateOut>(token, "PUT", `/aliquote/${anno}`, body);
      onSaved();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }
  return <form aria-label={`Aliquote ${anno}`} onSubmit={submit} className="grid gap-3 md:grid-cols-3">
    <label className="text-sm text-slate-700">Aliquota 0648<input name="aliquota_0648" required className="form-control" placeholder="0,003042" /></label>
    <label className="text-sm text-slate-700">Aliquota 0985<input name="aliquota_0985" required className="form-control" placeholder="0,002172" /></label>
    <label className="text-sm text-slate-700">Note<input name="notes" className="form-control" /></label>
    <div className="md:col-span-3"><ErrorNote error={error} /></div>
    <div><button type="submit" className="btn-primary" disabled={busy}>Salva aliquote</button></div>
  </form>;
}
