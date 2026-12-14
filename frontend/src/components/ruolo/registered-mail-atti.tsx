"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { getAttiRegisteredMailSummary, listAttiRegisteredMails } from "@/lib/registered-mail-api";
import type { AttiMail, AttiMailFile, AttiMailList, AttiMailSummary } from "@/types/registered-mail-atti";
import { PdfPreview } from "./notice-register/pdf-preview";
import { NOTIFICATIONS } from "./notice-register/presentation";

const PAGE_SIZE = 25;
const EMPTY: AttiMailList = { items: [], total: 0, page: 1, page_size: PAGE_SIZE };

export const ORIGIN_LABELS = { posta_online: "Posta Online", atti_2023: "Atti 2023" } as const;

export function OriginBadge({ origin }: { origin: keyof typeof ORIGIN_LABELS }) {
  const tone = origin === "atti_2023" ? "border-violet-200 bg-violet-50 text-violet-800" : "border-sky-200 bg-sky-50 text-sky-800";
  return <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${tone}`}>{ORIGIN_LABELS[origin]}</span>;
}

function formatDate(value: string | null): string {
  return value ? new Intl.DateTimeFormat("it-IT", { dateStyle: "short" }).format(new Date(value)) : "-";
}

function notificationLabel(state: string): string {
  return NOTIFICATIONS[state as keyof typeof NOTIFICATIONS] ?? state;
}

function FileLinks({ files, label, missing, token }: { files: AttiMailFile[]; label: string; missing: string; token: string }) {
  if (files.length === 0) return <p className="text-xs text-gray-400">{missing}</p>;
  return <>{files.map((file) => (
    <div key={file.evidence_id} className="text-xs text-gray-600">
      <p className="mt-2 font-semibold">{label} {file.name}</p>
      <PdfPreview token={token} path={`/${file.document_id}/evidenze/${file.evidence_id}/file`} name={file.name} />
    </div>
  ))}</>;
}

function AttiRow({ mail, token }: { mail: AttiMail; token: string }) {
  return (
    <tr>
      <td className="px-4 py-3"><OriginBadge origin="atti_2023" /></td>
      <td className="max-w-[280px] px-4 py-3">
        <p className="font-medium text-gray-900">{mail.recipient_name ?? "Destinatario non indicato"}</p>
        <p className="mt-1 text-xs text-gray-500">{mail.tax_code ?? "Codice fiscale assente"}</p>
      </td>
      <td className="px-4 py-3 text-gray-600">
        <p>{formatDate(mail.sent_at)}</p>
        <p className="mt-1 text-xs text-gray-500">Tracking {mail.tracking_code ?? "-"}</p>
        <p className="mt-1 text-xs text-gray-500">{mail.distinta ?? "Distinta non indicata"}</p>
      </td>
      <td className="px-4 py-3">
        <p className="font-semibold text-gray-900">Atto {mail.act_number}</p>
        <Link className="text-xs font-semibold text-[#1D4E35] hover:underline" href={`/ruolo/tributi/registro-avvisi?documento=${mail.document_id}`}>
          Apri nel registro
        </Link>
        <FileLinks files={mail.act_files} label="PDF atto" missing="PDF dell'atto non collegato" token={token} />
      </td>
      <td className="px-4 py-3">
        <FileLinks files={mail.card_files} label="Cartolina" missing="Cartolina non collegata" token={token} />
      </td>
      <td className="px-4 py-3 text-gray-600">
        <p>{notificationLabel(mail.notification_state)}</p>
        {mail.notified_on && <p className="mt-1 text-xs text-gray-500">Notificata il {formatDate(mail.notified_on)}</p>}
      </td>
    </tr>
  );
}

function AttiSummary({ summary }: { summary: AttiMailSummary }) {
  const cards = [["Raccomandate atti", summary.total], ["Con cartolina", summary.with_card], ["Notifiche perfezionate", summary.notified]] as const;
  return (
    <div className="grid gap-3 md:grid-cols-3">
      {cards.map(([label, value]) => (
        <div className="rounded-2xl border border-violet-100 bg-violet-50 p-4" key={label}>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-violet-700">{label}</p>
          <p className="mt-1 text-2xl font-semibold text-violet-900">{value}</p>
        </div>
      ))}
    </div>
  );
}

function useAttiMails(token: string, query: string, page: number) {
  const [state, setState] = useState<{ list: AttiMailList; summary: AttiMailSummary | null; error: string | null; loading: boolean }>(
    { list: EMPTY, summary: null, error: null, loading: true },
  );
  useEffect(() => {
    let active = true;
    const text = query.trim();
    const handle = window.setTimeout(() => {
      setState((current) => ({ ...current, loading: true }));
      Promise.all([
        listAttiRegisteredMails(token, { q: text.length >= 3 ? text : undefined, page, page_size: PAGE_SIZE }),
        getAttiRegisteredMailSummary(token),
      ]).then(
        ([list, summary]) => { if (active) setState({ list, summary, error: null, loading: false }); },
        (error: unknown) => {
          if (active) setState((current) => ({ ...current, loading: false, error: error instanceof Error ? error.message : "Errore caricamento raccomandate Atti 2023" }));
        },
      );
    }, 350);
    return () => { active = false; window.clearTimeout(handle); };
  }, [token, query, page]);
  return state;
}

function AttiResults({ list, token }: { list: AttiMailList; token: string }) {
  if (list.items.length === 0) return <p className="text-sm text-gray-500">Nessuna raccomandata degli Atti 2023 trovata.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full divide-y divide-gray-200 text-sm">
        <thead className="bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
          <tr>
            <th className="px-4 py-3">Origine</th>
            <th className="px-4 py-3">Destinatario</th>
            <th className="px-4 py-3">Spedizione</th>
            <th className="px-4 py-3">Atto</th>
            <th className="px-4 py-3">Cartolina</th>
            <th className="px-4 py-3">Notifica</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {list.items.map((mail) => <AttiRow key={mail.attempt_id} mail={mail} token={token} />)}
        </tbody>
      </table>
    </div>
  );
}

/** Letters of the 2023 acts from the notice register, shown read-only. */
export function RegisteredMailAtti({ token, query }: { token: string | null; query: string }) {
  return token ? <AttiSection query={query} token={token} /> : null;
}

function AttiSection({ token, query }: { token: string; query: string }) {
  const [page, setPage] = useState(1);
  const [lastQuery, setLastQuery] = useState(query);
  if (lastQuery !== query) { setLastQuery(query); setPage(1); }
  const { list, summary, error, loading } = useAttiMails(token, query, page);
  return (
    <section aria-label="Raccomandate Atti 2023" className="space-y-4 border-t border-[#edf1eb] pt-5">
      <div>
        <p className="text-lg font-semibold text-gray-900">Raccomandate degli Atti 2023</p>
        <p className="mt-1 max-w-3xl text-sm leading-6 text-gray-500">
          Solleciti cumulativi dei ruoli 2018-2020 spediti con le distinte cartacee di ottobre e novembre 2023. Sola lettura: collegamenti e notifiche si gestiscono nel registro.
        </p>
      </div>
      {summary && <AttiSummary summary={summary} />}
      {error ? <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>
        : loading ? <p className="text-sm text-gray-400">Caricamento raccomandate Atti 2023...</p>
          : <AttiResults list={list} token={token} />}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-gray-500">Atti 2023: pagina {page} · {list.items.length} raccomandate mostrate su {list.total}</p>
        <div className="flex gap-2">
          <button className="btn-secondary" disabled={page <= 1 || loading} onClick={() => setPage(page - 1)} type="button">Atti precedenti</button>
          <button className="btn-secondary" disabled={page * PAGE_SIZE >= list.total || loading} onClick={() => setPage(page + 1)} type="button">Atti successivi</button>
        </div>
      </div>
    </section>
  );
}
