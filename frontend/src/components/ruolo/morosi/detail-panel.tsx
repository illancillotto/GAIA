"use client";

import Link from "next/link";

import { Card, ErrorNote, euro, Table, useResource } from "@/components/ruolo/crea-avviso/shared";
import { NOTIFICATIONS, RECOVERIES } from "@/components/ruolo/notice-register/presentation";
import type { DebtorAct, DebtorDetail, DebtorNotice } from "@/types/ruolo-morosi";

import { Badge, day, readDebtors, SituationBadge } from "./shared";

const EXCLUDED = { ruolo_speciale: "Ruolo speciale", non_scaduto: "Non ancora scaduto", credito: "Credito del contribuente" };
const ROLES: Record<string, string> = { debitore: "debitore", avente_causa: "avente causa" };

function NoticeRow({ notice, acts }: { notice: DebtorNotice; acts: DebtorAct[] }) {
  const citing = acts.filter((act) => notice.document_ids.includes(act.id)).map((act) => act.document_number);
  return <tr>
    <td className="font-medium">{notice.number}<div className="text-xs font-normal text-gray-600">{notice.role_label} {notice.role_code}</div></td>
    <td>{day(notice.due_on)}</td>
    <td>{notice.status ?? "—"}{notice.last_dispatch && <div className="text-xs text-gray-600">Ultimo invio: {notice.last_dispatch}</div>}</td>
    <td className="whitespace-nowrap">{euro(notice.charged)}</td>
    <td className="whitespace-nowrap font-medium">{euro(notice.residual)}{notice.installments && <div className="text-xs font-normal text-gray-600">Rateizzato</div>}</td>
    <td>{notice.excluded ? <Badge text={EXCLUDED[notice.excluded]} /> : <SituationBadge situation={notice.situation} />}
      {citing.length > 0 && <div className="mt-1 text-xs text-gray-600">{citing.join(", ")}</div>}</td>
  </tr>;
}

function ActCard({ act, onOpen }: { act: DebtorAct; onOpen: (id: string) => void }) {
  const sent = act.dispatches === 0 ? "Nessuno registrato" : `${act.dispatches}, ultimo il ${day(act.last_sent_at)}`;
  return <li className="space-y-3 rounded-2xl border border-[#d8dfd3] p-4">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <h3 className="break-all font-semibold">{act.document_number}<span className="ml-2 text-sm font-normal text-gray-600">{act.source_system}</span></h3>
      <button type="button" className="btn-secondary" onClick={() => onOpen(act.id)}>Apri atto {act.document_number}</button>
    </div>
    <dl className="grid gap-3 text-sm sm:grid-cols-3">
      <div><dt className="text-gray-600">Notifica</dt><dd>{NOTIFICATIONS[act.notification_state]}{act.notified_on && ` il ${day(act.notified_on)}`}</dd></div>
      <div><dt className="text-gray-600">Invii</dt><dd>{sent}</dd></div>
      <div><dt className="text-gray-600">File</dt><dd>PDF: {act.pdf_count} | Cartoline: {act.receipt_count}</dd></div>
    </dl>
    <ul className="text-sm">{act.positions.map((position) => <li key={`${position.tax_year}:${position.reference}`}>{position.tax_year}: {position.reference} | STEP: {RECOVERIES[position.recovery_state]}</li>)}</ul>
    {act.recipients.length > 0 && <p className="text-sm">Destinatari: {act.recipients.map((person) => `${person.name ?? "senza nome"} (${ROLES[person.role ?? ""] ?? "ruolo non indicato"})`).join(", ")}</p>}
  </li>;
}

function Heading({ detail }: { detail: DebtorDetail }) {
  return <header className="flex flex-wrap items-start justify-between gap-4 rounded-[28px] border border-[#d8dfd3] bg-white p-5">
    <div><h2 className="text-2xl font-semibold text-[#1D4E35]">{detail.display_name ?? "Nominativo non disponibile"}</h2>
      <p className="text-sm text-gray-600">{detail.tax_code ?? "CF non disponibile"}</p>{detail.deceased && <Badge text="Deceduto" />}</div>
    <div><p className="text-sm text-gray-600">Residuo scaduto, tutti gli anni</p><p className="text-2xl font-semibold">{euro(detail.residual)}</p>
      {Number(detail.installment_residual) > 0 && <p className="text-sm text-gray-600">di cui rateizzato {euro(detail.installment_residual)}</p>}</div>
    <Link className="btn-secondary" href={`/utenze/${detail.subject_id}`}>Apri in Utenze</Link>
  </header>;
}

export function DetailPanel({ token, subjectId, onOpenAct }: { token: string; subjectId: string; onOpenAct: (id: string) => void }) {
  const { data, error } = useResource<DebtorDetail>(token, `/${subjectId}`, 0, readDebtors);
  if (error) return <ErrorNote error={error} />;
  if (data === null) return <p role="status">Caricamento contribuente...</p>;
  return <div className="space-y-5">
    <Heading detail={data} />
    <Card title="Avvisi aperti">
      <Table label="Avvisi aperti" head={["Avviso", "Scadenza", "Stato inCASS", "Carico", "Residuo", "Situazione"]}>
        {data.notices.map((notice) => <NoticeRow key={notice.id} notice={notice} acts={data.acts} />)}</Table>
      {data.notices.some((notice) => notice.excluded) && <p className="text-sm text-gray-600">Ruoli speciali, avvisi non scaduti e crediti non entrano nel residuo scaduto.</p>}
    </Card>
    <Card title="Atti registrati">
      {data.acts.length === 0 ? <p>Nessun atto nel registro per questo contribuente.</p> : <ul className="space-y-3">{data.acts.map((act) => <ActCard key={act.id} act={act} onOpen={onOpenAct} />)}</ul>}
    </Card>
  </div>;
}
