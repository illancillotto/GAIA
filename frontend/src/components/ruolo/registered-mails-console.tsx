"use client";

import { type Dispatch, type SetStateAction, useCallback, useEffect, useState } from "react";

import { EmptyState } from "@/components/ui/empty-state";
import { DocumentIcon, RefreshIcon } from "@/components/ui/icons";
import { getStoredAccessToken } from "@/lib/auth";
import { getTributiRegisteredMailSummary } from "@/lib/registered-mail-api";
import { listTributiRegisteredMails } from "@/lib/ruolo-api";
import { useSessionBootstrap } from "@/lib/use-session-bootstrap";
import type { RegisteredMailSummary } from "@/types/registered-mail-category";
import type { RuoloTributiRegisteredMailListResponse, RuoloTributiRegisteredMailResponse } from "@/types/ruolo";
import {
  RegisteredMailArchiveBadge, RegisteredMailArchiveReference, RegisteredMailOrigin, registeredMailArchive,
} from "./registered-mail-archive";
import { AvvisoDetailModal } from "./avviso-detail-modal";
import { RegisteredMailAssociationModal } from "./registered-mail-association-modal";
import { RegisteredMailCards } from "./registered-mail-cards";
import { isAnomaly, RegisteredMailCategoryControls } from "./registered-mail-category-action";
import {
  INITIAL_REGISTERED_MAIL_FILTERS,
  RegisteredMailFilters,
  type RegisteredMailFilterState,
  registeredMailListParams,
} from "./registered-mail-filters";
import { RegisteredMailReconciliation } from "./registered-mail-reconciliation";

const PAGE_SIZE = 25;

const EMPTY_RESPONSE: RuoloTributiRegisteredMailListResponse = {
  items: [],
  total: 0,
  page: 1,
  page_size: PAGE_SIZE,
};

const EMPTY_SUMMARY: RegisteredMailSummary = {
  total: 0,
  associated: 0,
  anomalies: 0,
  riordino: 0,
  atti_2023: 0,
  archivio_cartoline: 0,
};

const MATCH_STATUS_LABELS: Record<string, string> = {
  matched: "Associata",
  unmatched: "Non associata",
  ambiguous: "Ambigua",
  error: "Errore",
};

const RECOVERY_STATUS_LABELS: Record<string, string> = {
  pending: "Da recuperare",
  recovered: "Recuperata",
  not_applicable: "Non applicabile",
  not_recoverable: "Non recuperabile",
};

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("it-IT", { dateStyle: "short" }).format(new Date(value));
}

function formatMoney(value: number | null | undefined): string {
  if (value == null) return "-";
  return new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" }).format(value);
}

function matchStatusLabel(value: string): string {
  return MATCH_STATUS_LABELS[value] ?? value;
}

function recoveryStatusLabel(value: string): string {
  return RECOVERY_STATUS_LABELS[value] ?? value;
}

function matchStatusClassName(value: string): string {
  if (value === "matched") return "border-emerald-200 bg-emerald-50 text-emerald-700";
  if (value === "ambiguous") return "border-amber-200 bg-amber-50 text-amber-800";
  if (value === "unmatched") return "border-red-200 bg-red-50 text-red-700";
  return "border-gray-200 bg-gray-100 text-gray-700";
}

type RegisteredMailsConsoleProps = {
  className?: string;
  token?: string | null;
  canEdit?: boolean;
};

type AssociationActionProps = {
  canEdit: boolean;
  mail: RuoloTributiRegisteredMailResponse;
  onOpen: (mail: RuoloTributiRegisteredMailResponse) => void;
};

function AssociationAction({ canEdit, mail, onOpen }: AssociationActionProps) {
  if (!canEdit) return null;
  return (
    <button className="mt-2 text-xs font-semibold text-[#1D4E35] hover:underline" onClick={() => onOpen(mail)} type="button">
      {mail.avviso_id ? "Cambia associazione" : "Associa manualmente"}
    </button>
  );
}

function useMailAssociation(setResponse: Dispatch<SetStateAction<RuoloTributiRegisteredMailListResponse>>) {
  const [mail, setMail] = useState<RuoloTributiRegisteredMailResponse | null>(null);
  function save(updatedMail: RuoloTributiRegisteredMailResponse): void {
    setResponse((current) => ({
      ...current,
      items: current.items.map((item) => (item.id === updatedMail.id ? updatedMail : item)),
    }));
    setMail(null);
  }
  return { mail, open: setMail, close: () => setMail(null), save };
}

function AssociationDialog({
  association,
  token,
  onSaved,
}: {
  association: ReturnType<typeof useMailAssociation>;
  token: string | null;
  onSaved: () => void;
}) {
  if (!association.mail || !token) return null;
  function handleSaved(mail: RuoloTributiRegisteredMailResponse): void {
    association.save(mail);
    onSaved();
  }
  return (
    <RegisteredMailAssociationModal
      mail={association.mail}
      onClose={association.close}
      onSaved={handleSaved}
      token={token}
    />
  );
}

function resolveAccessToken(token: string | null | undefined): string | null {
  return token === undefined ? getStoredAccessToken() : token;
}

const SUMMARY_CARDS = [
  { label: "Risultati", box: "border-[#e2e9df] bg-[#fbfcfb]", title: "text-gray-500", value: "text-gray-900" },
  { label: "Associati totali", box: "border-emerald-100 bg-emerald-50", title: "text-emerald-700", value: "text-emerald-800" },
  { label: "Anomalie totali", box: "border-amber-100 bg-amber-50", title: "text-amber-700", value: "text-amber-800" },
  { label: "Riordino fondiario", box: "border-sky-100 bg-sky-50", title: "text-sky-700", value: "text-sky-800" },
  { label: "Atti 2023", box: "border-violet-100 bg-violet-50", title: "text-violet-700", value: "text-violet-800" },
  { label: "Solo cartolina", box: "border-stone-200 bg-stone-50", title: "text-stone-600", value: "text-stone-800" },
] as const;

function RegisteredMailSummary({ response, summary }: { response: RuoloTributiRegisteredMailListResponse; summary: RegisteredMailSummary }) {
  const values = [response.total, summary.associated, summary.anomalies, summary.riordino, summary.atti_2023, summary.archivio_cartoline];
  return (
    <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-6">
      {SUMMARY_CARDS.map((card, index) => (
        <div className={`rounded-2xl border p-4 ${card.box}`} key={card.label}>
          <p className={`text-xs font-semibold uppercase tracking-[0.18em] ${card.title}`}>{card.label}</p>
          <p className={`mt-1 text-2xl font-semibold ${card.value}`}>{values[index]}</p>
        </div>
      ))}
    </div>
  );
}

function mailRecipient(mail: RuoloTributiRegisteredMailResponse): string {
  return mail.recipient_name ?? mail.shipment_name ?? "Destinatario non letto";
}

type RegisteredMailRowProps = AssociationActionProps & { token: string | null; onChanged: () => void };

function RegisteredMailRow({ canEdit, mail, onChanged, onOpen, token }: RegisteredMailRowProps) {
  return (
    <tr className={isAnomaly(mail) ? "bg-amber-50/35" : undefined}>
      <td className="max-w-[320px] px-4 py-3">
        <p className="font-medium text-gray-900">{mailRecipient(mail)}</p>
        <p className="mt-1 line-clamp-2 text-xs leading-5 text-gray-500">
          {mail.recipient_address ?? "-"} {mail.recipient_city ? `· ${mail.recipient_city}` : ""}
        </p>
      </td>
      <td className="px-4 py-3 text-gray-600">
        <p>{mail.sent_at ? formatDate(mail.sent_at) : "Data invio non nota"}</p>
        <p className="mt-1 text-xs text-gray-500">Tracking {mail.tracking_number ?? "-"}</p>
        <RegisteredMailOrigin mail={mail} />
        <RegisteredMailCards canEdit={canEdit} mail={mail} token={token} />
      </td>
      <td className="px-4 py-3">
        <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${matchStatusClassName(mail.match_status)}`}>
          {matchStatusLabel(mail.match_status)}
        </span>
        <p className="mt-2 text-xs leading-5 text-gray-500">
          Score {mail.match_score ?? "-"} · {mail.match_reason ?? mail.anomaly_key ?? "nessuna nota"}
        </p>
        <RegisteredMailControls canEdit={canEdit} mail={mail} onChanged={onChanged} onOpen={onOpen} token={token} />
      </td>
      <td className="px-4 py-3 text-gray-600">
        <p>{recoveryStatusLabel(mail.recovery_status)}</p>
        <p className="mt-1 text-xs text-gray-500">{formatMoney(mail.price_amount)}</p>
      </td>
      <td className="px-4 py-3">
        <RegisteredMailTarget mail={mail} />
      </td>
    </tr>
  );
}

function RegisteredMailControls({ canEdit, mail, onChanged, onOpen, token }: RegisteredMailRowProps) {
  if (registeredMailArchive(mail)) return <RegisteredMailArchiveBadge mail={mail} />;
  const association = <AssociationAction canEdit={canEdit} mail={mail} onOpen={onOpen} />;
  return <RegisteredMailCategoryControls association={association} canEdit={canEdit} mail={mail} onChanged={onChanged} token={token} />;
}

function RegisteredMailTarget({ mail }: { mail: RuoloTributiRegisteredMailResponse }) {
  const [open, setOpen] = useState(false);
  const archive = registeredMailArchive(mail);
  if (archive) return <RegisteredMailArchiveReference archive={archive} />;
  if (!mail.avviso_id) return <span className="text-sm text-gray-400">Non associato</span>;
  return (
    <>
      <button className="font-semibold text-[#1D4E35] hover:underline" type="button" onClick={() => setOpen(true)}>
        Apri avviso
      </button>
      {open ? (
        <AvvisoDetailModal avvisoId={mail.avviso_id} subtitle={mailRecipient(mail)} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}

export function RegisteredMailsConsole({ className = "", token, canEdit = false }: RegisteredMailsConsoleProps) {
  const [response, setResponse] = useState<RuoloTributiRegisteredMailListResponse>(EMPTY_RESPONSE);
  const [summary, setSummary] = useState<RegisteredMailSummary>(EMPTY_SUMMARY);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState(INITIAL_REGISTERED_MAIL_FILTERS);
  const [page, setPage] = useState(1);
  const accessToken = resolveAccessToken(token);
  const association = useMailAssociation(setResponse);

  const loadData = useCallback(async (nextPage: number): Promise<void> => {
    if (!accessToken) return;
    setLoading(true);
    try {
      const [data, totals] = await Promise.all([
        listTributiRegisteredMails(accessToken, registeredMailListParams(filters, nextPage, PAGE_SIZE)),
        getTributiRegisteredMailSummary(accessToken),
      ]);
      setResponse(data);
      setSummary(totals);
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Errore caricamento raccomandate Poste Online");
    } finally {
      setLoading(false);
    }
  }, [accessToken, filters]);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      setPage(1);
      void loadData(1);
    }, 350);
    return () => window.clearTimeout(handle);
  }, [loadData]);

  const canGoBack = page > 1;
  const canGoForward = page * response.page_size < response.total;

  function updateFilters(changes: Partial<RegisteredMailFilterState>): void {
    setFilters({ ...filters, ...changes });
  }

  function goToPage(nextPage: number): void {
    setPage(nextPage);
    void loadData(nextPage);
  }

  return (
    <section id="raccomandate-poste" className={`scroll-mt-6 rounded-[28px] border border-[#d8dfd3] bg-white shadow-panel ${className}`}>
      <div className="border-b border-[#edf1eb] px-6 py-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full bg-[#e8f2ec] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#1D4E35]">
              <DocumentIcon className="h-3.5 w-3.5" />
              Raccomandate
            </p>
            <p className="mt-3 text-lg font-semibold text-gray-900">Posta Online, Atti 2023, Riordino e archivio cartoline.</p>
            <p className="mt-1 max-w-3xl text-sm leading-6 text-gray-500">
              Poste non fornisce l&apos;ID avviso GAIA: qui controlliamo associazioni automatiche, casi ambigui e raccomandate non collegate. Le raccomandate d&apos;archivio, importate dal NAS e dal registro Atti 2023, indicano procedura e atto e non si abbinano agli avvisi.
            </p>
          </div>
          <button className="btn-secondary" onClick={() => void loadData(page)} type="button">
            <RefreshIcon className="mr-2 h-4 w-4" />
            Aggiorna raccomandate
          </button>
        </div>
      </div>

      <div className="space-y-5 p-6">
        <RegisteredMailFilters filters={filters} onChange={updateFilters} />

        <RegisteredMailSummary response={response} summary={summary} />

        {error ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
        ) : loading ? (
          <p className="text-sm text-gray-400">Caricamento raccomandate...</p>
        ) : response.items.length === 0 ? (
          <EmptyState icon={DocumentIcon} title="Nessuna raccomandata trovata" description="Modifica la ricerca o i filtri." />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200 text-sm">
              <thead className="bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-4 py-3">Destinatario</th>
                  <th className="px-4 py-3">Spedizione</th>
                  <th className="px-4 py-3">Matching</th>
                  <th className="px-4 py-3">Recupero</th>
                  <th className="px-4 py-3">Avviso o atto</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {response.items.map((item) => (
                  <RegisteredMailRow canEdit={canEdit} key={item.id} mail={item} onChanged={() => void loadData(page)} onOpen={association.open} token={accessToken} />
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#edf1eb] pt-4">
          <p className="text-xs text-gray-500">
            Pagina {response.page} · {response.items.length} elementi mostrati su {response.total}
          </p>
          <div className="flex gap-2">
            <button className="btn-secondary" disabled={!canGoBack || loading} onClick={() => goToPage(page - 1)} type="button">
              Raccomandate precedente
            </button>
            <button className="btn-secondary" disabled={!canGoForward || loading} onClick={() => goToPage(page + 1)} type="button">
              Raccomandate successiva
            </button>
          </div>
        </div>
      </div>
      <AssociationDialog association={association} token={accessToken} onSaved={() => void loadData(page)} />
    </section>
  );
}

export function RegisteredMailsAccess() {
  const session = useSessionBootstrap();
  if (session.status !== "ready" || !session.token || !session.currentUser) {
    return <p role="status">Verifica accesso alle raccomandate...</p>;
  }
  const hasModule = session.currentUser.role === "super_admin" || session.currentUser.enabled_modules.includes("ruolo");
  if (!hasModule || !session.grantedSectionKeys.includes("ruolo.tributi.view")) {
    return <p role="alert">Accesso alle raccomandate non autorizzato.</p>;
  }
  const canEdit = session.grantedSectionKeys.includes("ruolo.tributi.manage_status");
  return <>
    <RegisteredMailReconciliation canEdit={canEdit} token={session.token} />
    <RegisteredMailsConsole canEdit={canEdit} key={session.token} token={session.token} />
  </>;
}
