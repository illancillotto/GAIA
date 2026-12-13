import Link from "next/link";
import type { ReactNode } from "react";

import { Fact } from "../directory-ui";
import {
  currentMonth, formatBytes, formatDate, formatDateTime, formatMinutes, formatQuantity, latestSignals, topPeers, trafficTotals,
  type ModuleAccess, type OperatorBundle, type OperatorRow,
} from "./operator-model";
import { Badge } from "@/components/ui/badge";

const NETWORK_ASSISTANT_HREF =
  "/wiki?q=La%20pagina%20Tracking%20Rete%20e%20in%20costruzione.%20Indicami%20come%20verificare%20operatori%2C%20device%20assegnati%20e%20segnali%20di%20rete%20dal%20modulo%20network%20di%20GAIA.";

type ListItem = { id: string; title: string; note?: string | null; value: ReactNode };

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-gray-100 pt-5 first:border-t-0 first:pt-0">
      <h3 className="mb-3 text-sm font-medium text-gray-700">{title}</h3>
      {children}
    </section>
  );
}

function ItemList({ items, empty }: { items: ListItem[]; empty: string }) {
  if (items.length === 0) return <p className="text-sm text-gray-500">{empty}</p>;
  return (
    <ul className="divide-y divide-gray-100">
      {items.map(({ id, title, note, value }) => (
        <li key={id} className="flex items-start justify-between gap-4 py-2.5 text-sm first:pt-0">
          <div className="min-w-0">
            <p className="break-words font-medium text-gray-900">{title}</p>
            {note ? <p className="mt-0.5 text-xs text-gray-500">{note}</p> : null}
          </div>
          <div className="shrink-0 text-right text-xs text-gray-600">{value}</div>
        </li>
      ))}
    </ul>
  );
}

function Unavailable({ children }: { children: ReactNode }) {
  return <p className="rounded-xl bg-gray-50 p-4 text-sm text-gray-600">{children}</p>;
}

function GaiaAccount({ row, access }: { row: OperatorRow; access: ModuleAccess }) {
  const { operator, gaiaUser } = row;
  if (operator.gaia_user_id === null) return <Unavailable>Nessun utente GAIA collegato. Il collegamento si fa dalla gestione operatori.</Unavailable>;
  if (!access.accessi) return <Unavailable>Il tuo profilo non ha accesso agli utenti GAIA.</Unavailable>;
  if (!gaiaUser) return <Unavailable>L&apos;utente GAIA collegato non è più disponibile.</Unavailable>;
  return (
    <dl className="grid gap-4 sm:grid-cols-3">
      <Fact label="Utente">{gaiaUser.username}{gaiaUser.is_active ? "" : " (inattivo)"}</Fact>
      <Fact label="Ultimo accesso">{formatDateTime(gaiaUser.last_login_at, "Mai")}</Fact>
      <Fact label="Numero di accessi">{gaiaUser.login_count ?? 0}</Fact>
    </dl>
  );
}

export function SummaryTab({ row, bundle, access }: { row: OperatorRow; bundle: OperatorBundle; access: ModuleAccess }) {
  const { operator, issues } = row;
  const signals = latestSignals(bundle).map(({ label, at, note }) => ({ id: label, title: label, note, value: formatDateTime(at) }));
  return (
    <div className="space-y-6">
      {issues.length > 0 ? (
        <section className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900" aria-label="Da verificare">
          <h3 className="font-medium">Da verificare</h3>
          <ul className="mt-1 list-inside list-disc">{issues.map((issue) => <li key={issue}>{issue}</li>)}</ul>
        </section>
      ) : null}
      <Section title="Utente GAIA">
        <GaiaAccount row={row} access={access} />
        <div className="mt-4 flex flex-wrap gap-2">
          {operator.gaia_user_id !== null ? <Link className="btn-secondary" href={`/gaia/users?userId=${operator.gaia_user_id}`}>Gestisci utente GAIA</Link> : null}
          <Link className="btn-secondary" href={`/operazioni/operatori?operatorId=${encodeURIComponent(operator.id)}`}>Gestisci in Operazioni</Link>
        </div>
      </Section>
      <Section title="Ultimi segnali"><ItemList items={signals} empty="Nessuna attività registrata." /></Section>
    </div>
  );
}

export function PresenzeTab({ bundle, access }: { bundle: OperatorBundle; access: ModuleAccess }) {
  const { collaborator, presenzeSummary, presenzeAnomalies } = bundle;
  if (!access.presenze) return <Unavailable>Il tuo profilo non ha accesso al modulo Giornaliere.</Unavailable>;
  if (!collaborator) return <Unavailable>Nessun collaboratore delle giornaliere collegato a questo operatore.</Unavailable>;
  const month = currentMonth().label;
  const balances = presenzeSummary.slice(0, 6).map((item) => ({
    id: String(item.id),
    title: item.description,
    note: item.valid_from ? `${formatDate(item.valid_from)} - ${formatDate(item.valid_to)}` : month,
    value: <><p>Saldo {formatMinutes(item.saldo_minutes)}</p><p>Fruito {formatMinutes(item.fruito_minutes)}</p></>,
  }));
  return (
    <div className="space-y-6">
      <Section title={`Situazione di ${month}`}>
        <dl className="grid gap-4 sm:grid-cols-3">
          <Fact label="Matricola">{collaborator.employee_code || "—"}</Fact>
          <Fact label="Ultima presenza">{formatDateTime(collaborator.last_seen_at)}</Fact>
          <Fact label="Giornate con anomalie"><span className={presenzeAnomalies > 0 ? "text-amber-700" : undefined}>{presenzeAnomalies}</span></Fact>
        </dl>
        <Link className="btn-secondary mt-4 inline-flex" href={`/presenze/collaboratori/${collaborator.id}`}>Apri le giornaliere</Link>
      </Section>
      <Section title="Saldi ed eventi"><ItemList items={balances} empty="Nessun saldo disponibile per il mese corrente." /></Section>
    </div>
  );
}

export function NetworkTab({ bundle: { devices }, access }: { bundle: OperatorBundle; access: ModuleAccess }) {
  if (!access.rete) return <Unavailable>Il tuo profilo non ha accesso al modulo Rete.</Unavailable>;
  if (devices.length === 0) return <Unavailable>Nessun dispositivo di rete assegnato a questo operatore.</Unavailable>;
  const { allowed, blocked, bytes } = trafficTotals(devices);
  const deviceItems = devices.map((device) => ({
    id: String(device.id),
    title: device.resolved_label ?? device.ip_address,
    note: `${device.ip_address} · ${device.operating_system || device.device_type || "Tipo non rilevato"}`,
    value: <><p>{device.traffic_summary?.total_events ?? 0} eventi</p><p>{device.traffic_summary?.blocked_events ?? 0} bloccati</p></>,
  }));
  const peers = topPeers(devices).map(({ label, bytes: size, count }) => ({ id: label, title: label, note: formatBytes(size), value: `${count} eventi` }));
  return (
    <div className="space-y-6">
      <Section title="Traffico">
        <dl className="grid gap-4 sm:grid-cols-3">
          <Fact label="Dati scambiati">{formatBytes(bytes)}</Fact>
          <Fact label="Eventi consentiti">{allowed}</Fact>
          <Fact label="Eventi bloccati"><span className={blocked > 0 ? "text-amber-700" : undefined}>{blocked}</span></Fact>
        </dl>
      </Section>
      <Section title="Dispositivi assegnati"><ItemList items={deviceItems} empty="" /></Section>
      <Section title="Siti e servizi più usati"><ItemList items={peers} empty="Nessun sito rilevante." /></Section>
      <Link className="inline-block text-sm font-medium text-[#1D4E35] hover:underline" href={NETWORK_ASSISTANT_HREF}>Chiedi all&apos;assistente rete</Link>
    </div>
  );
}

export function VehiclesTab({ bundle: { detail } }: { bundle: OperatorBundle }) {
  const { stats, current_fuel_cards: cards, recent_usage_sessions: sessions, recent_fuel_logs: fuelLogs } = detail;
  const sessionItems = sessions.slice(0, 3).map((item) => ({
    id: item.id, title: item.vehicle_label, note: formatDateTime(item.started_at), value: formatQuantity(item.km_travelled, "km"),
  }));
  const fuelItems = fuelLogs.slice(0, 3).map((item) => ({
    id: item.id, title: item.vehicle_label, note: [formatDateTime(item.fueled_at), item.station_name].filter(Boolean).join(" · "), value: formatQuantity(item.liters, "L"),
  }));
  return (
    <div className="space-y-6">
      <Section title="Totali">
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Fact label="Usi dei mezzi">{stats.usage_sessions_count ?? 0}</Fact>
          <Fact label="Percorsi">{formatQuantity(stats.total_km_travelled, "km")}</Fact>
          <Fact label="Rifornimenti">{stats.fuel_logs_count ?? 0}</Fact>
          <Fact label="Carburante">{formatQuantity(stats.total_liters, "L")}</Fact>
        </dl>
      </Section>
      <Section title="Carte carburante">
        {cards.length > 0
          ? <div className="flex flex-wrap gap-1.5">{cards.map((card) => <Badge key={card.id}>{card.codice || card.pan}</Badge>)}</div>
          : <p className="text-sm text-gray-500">Nessuna carta assegnata.</p>}
      </Section>
      <Section title="Ultimi usi"><ItemList items={sessionItems} empty="Nessun uso registrato." /></Section>
      <Section title="Ultimi rifornimenti"><ItemList items={fuelItems} empty="Nessun rifornimento registrato." /></Section>
    </div>
  );
}
