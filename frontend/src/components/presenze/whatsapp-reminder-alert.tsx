import Link from "next/link";

import type { PresenzeDailyRecord } from "@/types/api";
import { WhatsAppManualMessage } from "./whatsapp-manual-message";

function isPastWorkDate(value: string): boolean {
  const today = new Date();
  const current = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  return value < current;
}

function isClosedUnvalidatedDay(record: PresenzeDailyRecord): boolean {
  return isPastWorkDate(record.work_date) && record.validation_status !== "validated";
}

function hasIncompletePunch(record: PresenzeDailyRecord): boolean {
  return record.punches.some((punch) => Boolean(punch.entry_time) !== Boolean(punch.exit_time));
}

export function isWhatsAppReminderCandidate(record: PresenzeDailyRecord): boolean {
  return isClosedUnvalidatedDay(record) && hasIncompletePunch(record);
}

export function WhatsAppReminderAlert({ record }: { record: PresenzeDailyRecord }) {
  if (!isClosedUnvalidatedDay(record)) return null;
  if (!hasIncompletePunch(record)) {
    if (!(record.detail_anomalies?.length || (!record.punches.length && (record.teo_minutes ?? 0) > 0))) return null;
    return <WhatsAppManualMessage recordId={record.id} />;
  }
  return (
    <>
    <div className="mt-4 rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sky-950" role="status">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-sky-700">Avviso promemoria WhatsApp</p>
          <p className="mt-1 text-sm font-medium">Questa giornata presenta una timbratura incompleta e può entrare nel prossimo invio.</p>
          <p className="mt-1 text-xs text-sky-800">Il messaggio parte solo per giornate chiuse non validate, con utente GAIA collegato e numero valido, se il provider WhatsApp è abilitato.</p>
        </div>
        <Link className="btn-secondary shrink-0 border-sky-300 bg-white text-sky-800 hover:bg-sky-100" href="/presenze/whatsapp">
          Gestisci WhatsApp
        </Link>
      </div>
    </div>
    <WhatsAppManualMessage recordId={record.id} />
    </>
  );
}
