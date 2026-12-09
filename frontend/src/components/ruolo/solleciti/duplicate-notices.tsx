"use client";

import { useEffect, useState, type FormEvent } from "react";
import { request } from "@/lib/api";
import { NOTICE_FIELD, NoticeError, NoticePanel } from "./notice-edit-ui";
import { CUMULATIVE_API, cumulativeHeaders } from "./notice-source-picker";

// Backend message of an overlap with another active GAIA notice (notice_cumulative_sources).
export const ACTIVE_OVERLAP = "compare anche in un altro avviso GAIA ancora attivo";

export type DuplicateNotice = {
  id: string;
  number: string | null;
  name: string | null;
  years: number[];
  created_at: string;
  batch_title: string;
  recipient_copy: boolean;
  cancellable: boolean;
  blocker: string | null;
};

const created = new Intl.DateTimeFormat("it-IT", { dateStyle: "short" });

export function DuplicateNotices({ token, itemId, onCancelled }: { token: string; itemId: string; onCancelled: () => void }) {
  const [rows, setRows] = useState<DuplicateNotice[]>();
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    request<DuplicateNotice[]>(`${CUMULATIVE_API}/avvisi/${itemId}/doppioni`, { headers: cumulativeHeaders(token), signal: controller.signal })
      .then(setRows)
      .catch((failure: Error) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [itemId, token]);
  if (error) return <NoticeError>{error}</NoticeError>;
  if (!rows?.length) return null;
  return <NoticePanel title="Avvisi doppi">
    <p className="text-sm text-slate-600">Le stesse posizioni sono in questi avvisi. Un doppione mai spedito si può annullare: resta nello storico e viene collegato a questo avviso nel Registro.</p>
    <ul className="grid gap-3">
      {rows.map(row => <DuplicateRow key={row.id} token={token} itemId={itemId} row={row} onCancelled={onCancelled} />)}
    </ul>
  </NoticePanel>;
}

function DuplicateRow({ token, itemId, row, onCancelled }: { token: string; itemId: string; row: DuplicateNotice; onCancelled: () => void }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const label = `${row.number ?? "Senza numero"} · ${row.name ?? "Senza nome"}`;

  async function cancel(event: FormEvent) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      await request(`${CUMULATIVE_API}/avvisi/${itemId}/doppioni/${row.id}/annulla`, { method: "POST", headers: cumulativeHeaders(token), body: JSON.stringify({ reason }) });
      onCancelled();
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }

  return <li aria-label={label} className="rounded-xl border border-[#e3e9e3] bg-[#f7f9f6] px-4 py-3">
    <p className="font-medium text-slate-900">{label}{row.recipient_copy && <span className="font-normal text-slate-600"> · copia per destinatario</span>}</p>
    <p className="text-sm text-slate-600">{row.batch_title} · generato il {created.format(new Date(row.created_at))} · {row.years.join(", ")}</p>
    {row.cancellable
      ? <form className="mt-3 grid gap-2" onSubmit={cancel}>
        <label className="text-sm text-slate-700">Motivo dell&apos;annullamento
          <input className={NOTICE_FIELD} value={reason} minLength={3} maxLength={500} required onChange={event => setReason(event.target.value)} />
        </label>
        {error && <NoticeError>{error}</NoticeError>}
        <button type="submit" className="btn-secondary justify-self-start" disabled={busy || reason.trim().length < 3}>
          {busy ? "Annullamento…" : "Annulla doppione mai spedito"}
        </button>
      </form>
      : <p className="mt-2 text-sm text-amber-900">Non annullabile: {row.blocker}</p>}
  </li>;
}
