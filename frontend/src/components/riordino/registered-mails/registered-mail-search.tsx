"use client";

import { useCallback, useEffect, useState } from "react";

import { RegisteredMailSubjectCell } from "@/components/riordino/registered-mails/registered-mail-subject-cell";
import { TaxCodeLinkPanel } from "@/components/riordino/registered-mails/tax-code-link-panel";
import {
  getRiordinoRegisteredMailSummary,
  listRiordinoRegisteredMails,
} from "@/lib/riordino-api";
import { useSessionBootstrap } from "@/lib/use-session-bootstrap";
import type {
  RiordinoRegisteredMail,
  RiordinoRegisteredMailFilters,
  RiordinoRegisteredMailList,
  RiordinoRegisteredMailSummary,
} from "@/types/riordino";

const PAGE_SIZE = 50;
const VIEW_SECTION = "riordino.raccomandate";
const MANAGE_SECTION = "riordino.raccomandate.manage";

type LinkStatus = NonNullable<RiordinoRegisteredMailFilters["link_status"]>;

function formatDate(value: string | null): string {
  return value ? new Intl.DateTimeFormat("it-IT", { dateStyle: "short" }).format(new Date(value)) : "-";
}

function SummaryCards({ summary }: { summary: RiordinoRegisteredMailSummary | null }) {
  const cards = [
    ["Raccomandate Riordino", summary?.total],
    ["Collegate all'anagrafica", summary?.linked],
    ["Da collegare", summary?.unlinked],
  ] as const;
  return (
    <div className="grid gap-3 md:grid-cols-3">
      {cards.map(([label, value]) => (
        <div className="rounded-2xl border border-[#e2e9df] bg-[#fbfcfb] p-4" key={label}>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gray-500">{label}</p>
          <p className="mt-1 text-2xl font-semibold text-gray-900">{value ?? "-"}</p>
        </div>
      ))}
    </div>
  );
}

function MailRow({ canManage, mail, token, onUpdated }: {
  canManage: boolean;
  mail: RiordinoRegisteredMail;
  token: string;
  onUpdated: (mail: RiordinoRegisteredMail) => void;
}) {
  return (
    <tr>
      <td className="max-w-[300px] px-4 py-3">
        <p className="font-medium text-gray-900">{mail.recipient_name ?? "Destinatario non letto"}</p>
        <p className="mt-1 text-xs text-gray-500">
          {mail.recipient_address ?? "-"} {mail.recipient_city ? `· ${mail.recipient_city}` : ""}
        </p>
        <p className="mt-1 text-xs text-gray-500">CF {mail.recipient_tax_code ?? "non indicato"}</p>
      </td>
      <td className="px-4 py-3 text-xs text-gray-600">
        <p className="text-sm">{formatDate(mail.sent_at)}</p>
        <p>Tracking {mail.tracking_number ?? "-"}</p>
        <p>Spedizione {mail.shipment_id}</p>
        <p>{mail.status_label ?? ""}</p>
      </td>
      <td className="max-w-[320px] px-4 py-3">
        <RegisteredMailSubjectCell canManage={canManage} mail={mail} onUpdated={onUpdated} token={token} />
      </td>
    </tr>
  );
}

type Filters = { q: string; sent_on: string; link_status: LinkStatus };

function SearchFilters({ filters, onChange }: { filters: Filters; onChange: (changes: Partial<Filters>) => void }) {
  return (
    <div className="grid gap-3 md:grid-cols-[minmax(0,1fr),180px,200px]">
      <input
        aria-label="Cerca raccomandate"
        className="rounded-xl border border-gray-200 px-4 py-3 text-sm"
        onChange={(event) => onChange({ q: event.target.value })}
        placeholder="Nome, codice fiscale, indirizzo, comune, tracking, spedizione"
        type="search"
        value={filters.q}
      />
      <input
        aria-label="Data invio"
        className="rounded-xl border border-gray-200 px-4 py-3 text-sm"
        onChange={(event) => onChange({ sent_on: event.target.value })}
        type="date"
        value={filters.sent_on}
      />
      <select
        aria-label="Collegamento"
        className="rounded-xl border border-gray-200 px-4 py-3 text-sm"
        onChange={(event) => onChange({ link_status: event.target.value as LinkStatus })}
        value={filters.link_status}
      >
        <option value="">Tutte</option>
        <option value="linked">Collegate</option>
        <option value="unlinked">Da collegare</option>
      </select>
    </div>
  );
}

function MailTable({ canManage, list, token, onUpdated }: {
  canManage: boolean;
  list: RiordinoRegisteredMailList | null;
  token: string;
  onUpdated: (mail: RiordinoRegisteredMail) => void;
}) {
  if (list === null) return <p className="text-sm text-gray-400">Caricamento raccomandate...</p>;
  if (list.items.length === 0) return <p className="text-sm text-gray-500">Nessuna raccomandata trovata.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full divide-y divide-gray-200 text-sm">
        <thead className="bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
          <tr>
            <th className="px-4 py-3">Destinatario</th>
            <th className="px-4 py-3">Invio</th>
            <th className="px-4 py-3">Anagrafica</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {list.items.map((mail) => (
            <MailRow canManage={canManage} key={mail.id} mail={mail} onUpdated={onUpdated} token={token} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function RegisteredMailSearch({ token, canManage }: { token: string; canManage: boolean }) {
  const [filters, setFilters] = useState<Filters>({ q: "", sent_on: "", link_status: "" as LinkStatus });
  const [page, setPage] = useState(1);
  const [list, setList] = useState<RiordinoRegisteredMailList | null>(null);
  const [summary, setSummary] = useState<RiordinoRegisteredMailSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (): Promise<void> => {
    try {
      const [data, totals] = await Promise.all([
        listRiordinoRegisteredMails(token, { ...filters, page, page_size: PAGE_SIZE }),
        getRiordinoRegisteredMailSummary(token),
      ]);
      setList(data);
      setSummary(totals);
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Errore caricamento raccomandate");
    }
  }, [filters, page, token]);

  useEffect(() => {
    const handle = window.setTimeout(() => void load(), 300);
    return () => window.clearTimeout(handle);
  }, [load]);

  function update(changes: Partial<Filters>): void {
    setFilters((current) => ({ ...current, ...changes }));
    setPage(1);
  }

  /** Rows can only be updated once the list has loaded. */
  function replace(mail: RiordinoRegisteredMail): void {
    setList((current) => {
      const loaded = current as RiordinoRegisteredMailList;
      return { ...loaded, items: loaded.items.map((item) => (item.id === mail.id ? mail : item)) };
    });
    void getRiordinoRegisteredMailSummary(token).then(setSummary, () => undefined);
  }

  const hasNext = list !== null && page * list.page_size < list.total;
  return (
    <section className="space-y-5 rounded-[28px] border border-[#d8dfd3] bg-white p-6 shadow-panel">
      <SummaryCards summary={summary} />
      {canManage ? <TaxCodeLinkPanel onApplied={() => void load()} token={token} /> : null}
      <SearchFilters filters={filters} onChange={update} />
      {error ? <p className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{error}</p> : null}
      <MailTable canManage={canManage} list={list} onUpdated={replace} token={token} />
      <div className="flex items-center justify-between border-t border-[#edf1eb] pt-4 text-xs text-gray-500">
        <p>Pagina {page} · {list?.total ?? 0} raccomandate</p>
        <div className="flex gap-2">
          <button className="btn-secondary" disabled={page === 1} onClick={() => setPage(page - 1)} type="button">
            Precedente
          </button>
          <button className="btn-secondary" disabled={!hasNext} onClick={() => setPage(page + 1)} type="button">
            Successiva
          </button>
        </div>
      </div>
    </section>
  );
}

export function RegisteredMailSearchAccess() {
  const session = useSessionBootstrap();
  if (session.status !== "ready" || !session.token) {
    return <p role="status">Verifica accesso alle raccomandate...</p>;
  }
  if (!session.grantedSectionKeys.includes(VIEW_SECTION)) {
    return <p role="alert">Accesso alle raccomandate del Riordino non autorizzato.</p>;
  }
  return <RegisteredMailSearch canManage={session.grantedSectionKeys.includes(MANAGE_SECTION)} token={session.token} />;
}
