import type { RuoloTributiRegisteredMailResponse } from "@/types/ruolo";

/** Registered letters known only from the office archive (NAS and notice register). */
export type RegisteredMailArchive = {
  origin: string;
  procedure: string;
  act_number?: string | null;
  tax_code?: string | null;
  notification_state?: string | null;
  notified_on?: string | null;
  cards?: string[];
  card_file?: string | null;
  receipt_file?: string | null;
  scan_date?: string | null;
};

const ORIGIN_LABELS: Record<string, string> = {
  registro_atti_2023: "Registro Atti 2023",
  nas_riordino_2024: "Ricevuta Riordino (NAS)",
  nas_cartoline: "Cartolina scansionata (NAS)",
};

const BADGES: Record<string, { label: string; className: string }> = {
  riordino_fondiario: { label: "Riordino fondiario", className: "border-sky-200 bg-sky-50 text-sky-800" },
  atti_2023: { label: "Atti 2023", className: "border-violet-200 bg-violet-50 text-violet-800" },
  archivio_cartoline: { label: "Solo cartolina", className: "border-stone-200 bg-stone-50 text-stone-700" },
};

const NOTIFICATION_LABELS: Record<string, string> = {
  perfezionata: "Notifica perfezionata",
  da_verificare: "Notifica da verificare",
};

export function registeredMailArchive(mail: RuoloTributiRegisteredMailResponse): RegisteredMailArchive | null {
  const archive = mail.raw_payload_json?.archive;
  if (!archive || typeof archive !== "object") return null;
  return archive as RegisteredMailArchive;
}

function formatDay(value: string): string {
  return new Intl.DateTimeFormat("it-IT", { dateStyle: "short" }).format(new Date(value));
}

function notificationLabel(archive: RegisteredMailArchive): string | null {
  if (!archive.notification_state) return null;
  const label = NOTIFICATION_LABELS[archive.notification_state] ?? archive.notification_state;
  return archive.notified_on ? `${label} il ${formatDay(archive.notified_on)}` : label;
}

function archiveFiles(archive: RegisteredMailArchive): string[] {
  return [...(archive.cards ?? []), archive.card_file, archive.receipt_file].filter(
    (name): name is string => Boolean(name),
  );
}

/** Origin of the row in the shipment column: archive rows have no Poste shipment id. */
export function RegisteredMailOrigin({ mail }: { mail: RuoloTributiRegisteredMailResponse }) {
  const archive = registeredMailArchive(mail);
  if (!archive) return <p className="mt-1 text-xs text-gray-500">Invio {mail.source_shipment_id}</p>;
  return (
    <>
      <p className="mt-1 text-xs text-gray-500">Origine: {ORIGIN_LABELS[archive.origin] ?? archive.origin}</p>
      {archive.scan_date ? <p className="mt-1 text-xs text-gray-500">Cartolina scansionata il {formatDay(archive.scan_date)}</p> : null}
    </>
  );
}

/** Archive rows are read-only: a badge for their category, no association or category action. */
export function RegisteredMailArchiveBadge({ mail }: { mail: RuoloTributiRegisteredMailResponse }) {
  const badge = BADGES[(mail as { category?: string | null }).category ?? ""];
  if (!badge) return null;
  return (
    <span className={`mt-2 inline-block rounded-full border px-2.5 py-1 text-xs font-semibold ${badge.className}`}>
      {badge.label}
    </span>
  );
}

/** Procedure, act and archive files, shown where Poste rows show their avviso. */
export function RegisteredMailArchiveReference({ archive }: { archive: RegisteredMailArchive }) {
  const notification = notificationLabel(archive);
  const files = archiveFiles(archive);
  return (
    <div className="max-w-[260px] space-y-1 text-xs leading-5 text-gray-600">
      {archive.act_number ? <p className="text-sm font-semibold text-gray-900">Atto {archive.act_number}</p> : null}
      <p>{archive.procedure}</p>
      {archive.tax_code ? <p>CF {archive.tax_code}</p> : null}
      {notification ? <p>{notification}</p> : null}
      {files.map((name) => (
        <p className="break-all text-gray-500" key={name}>File: {name}</p>
      ))}
    </div>
  );
}
