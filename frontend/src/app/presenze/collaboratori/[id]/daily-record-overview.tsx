import {
  formatAbsenceCause,
  formatHours,
  formatRequestDescription,
  recoveryBadgeLabel,
  requestBadgeLabel,
} from "@/lib/presenze-collaboratore-detail-helpers";
import type { PresenzeDailyRecord } from "@/types/api";

/*
 * Sezioni read-only di una giornaliera nel cartellino del collaboratore:
 * ricevono soltanto il record e non hanno stato ne callback.
 */
type DailyRecordProps = {
  record: PresenzeDailyRecord;
};

/** Intestazione della giornata: data, orario, stato e badge delle ore. */
export function DailyRecordHeading({ record }: DailyRecordProps) {
  return (
    <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
      <div>
        <p className="font-medium text-gray-900">{record.work_date}</p>
        <p className="text-xs text-gray-500">
          Orario{" "}
          {record.detail_programmed_schedule ?? record.schedule_code ?? "—"} ·
          Stato {record.detail_status ?? record.stato ?? "—"}
        </p>
      </div>
      <div className="flex flex-wrap gap-2 text-xs">
        <span className="rounded-full bg-white px-2.5 py-1 text-gray-700">
          Ord. {formatHours(record.ordinary_minutes)}
        </span>
        <span className="rounded-full bg-white px-2.5 py-1 text-gray-700">
          Ass. {formatHours(record.absence_minutes)}
        </span>
        <span className="rounded-full bg-white px-2.5 py-1 text-gray-700">
          Straord. {formatHours(record.straordinario_minutes)}
        </span>
        <span className="rounded-full bg-white px-2.5 py-1 text-gray-700">
          MPE {formatHours(record.mpe_minutes)}
        </span>
        {requestBadgeLabel(record) ? (
          <span className="rounded-full bg-sky-100 px-2.5 py-1 text-sky-800">
            {requestBadgeLabel(record)}
          </span>
        ) : null}
        {record.special_day ? (
          <span className="rounded-full bg-amber-100 px-2.5 py-1 text-amber-800">
            Giorno speciale
          </span>
        ) : null}
        {recoveryBadgeLabel(record) ? (
          <span className="rounded-full bg-violet-100 px-2.5 py-1 text-violet-800">
            {recoveryBadgeLabel(record)}
          </span>
        ) : null}
      </div>
    </div>
  );
}

/** Fasce, tipo orario, ore teoriche e ore di assenza della giornata. */
export function DailyRecordScheduleDetails({ record }: DailyRecordProps) {
  return (
    <div className="mt-3 grid gap-3 md:grid-cols-4">
      <div className="rounded-xl border border-white bg-white px-3 py-2 text-sm text-gray-700">
        <span className="font-medium text-gray-900">Fasce:</span>{" "}
        {record.detail_time_slots ?? "—"}
      </div>
      <div className="rounded-xl border border-white bg-white px-3 py-2 text-sm text-gray-700">
        <span className="font-medium text-gray-900">Tipo:</span>{" "}
        {record.detail_schedule_type ?? "—"}
      </div>
      <div className="rounded-xl border border-white bg-white px-3 py-2 text-sm text-gray-700">
        <span className="font-medium text-gray-900">Ore teoriche:</span>{" "}
        {record.detail_theoretical_hours ?? formatHours(record.teo_minutes)}
      </div>
      <div className="rounded-xl border border-white bg-white px-3 py-2 text-sm text-gray-700">
        <span className="font-medium text-gray-900">Ore assenza:</span>{" "}
        {record.detail_absence_hours ?? formatHours(record.absence_minutes)}
      </div>
    </div>
  );
}

/** Causale, richiesta e stato, mostrati solo se la giornata ne ha almeno uno. */
export function DailyRecordRequestDetails({ record }: DailyRecordProps) {
  return record.request_description ||
    record.resolved_absence_cause ||
    record.request_status ? (
    <div className="mt-3 grid gap-3 md:grid-cols-4">
      <div className="rounded-xl border border-sky-100 bg-sky-50 px-3 py-2 text-sm text-sky-900">
        <span className="font-medium text-sky-950">Causale:</span>{" "}
        {formatAbsenceCause(record.resolved_absence_cause)}
      </div>
      <div className="rounded-xl border border-sky-100 bg-sky-50 px-3 py-2 text-sm text-sky-900 md:col-span-2">
        <span className="font-medium text-sky-950">Richiesta:</span>{" "}
        {formatRequestDescription(record.request_description)}
      </div>
      <div className="rounded-xl border border-sky-100 bg-sky-50 px-3 py-2 text-sm text-sky-900">
        <span className="font-medium text-sky-950">Stato:</span>{" "}
        {record.request_status ?? "—"}
      </div>
    </div>
  ) : null;
}

/** Timbrature della giornata seguite dalle eventuali evidenze. */
export function DailyRecordPunches({ record }: DailyRecordProps) {
  return (
    <>
      <div className="mt-3 grid gap-2 md:grid-cols-3">
        {record.punches.map((punch) => (
          <div
            key={punch.id}
            className="rounded-xl border border-white bg-white px-3 py-2 text-sm text-gray-700"
          >
            Timbratura {punch.sequence}: {punch.entry_time ?? "—"} /{" "}
            {punch.exit_time ?? "—"}
          </div>
        ))}
      </div>
      {record.evidenze ? (
        <p className="mt-3 text-sm text-gray-600">
          Evidenze: {record.evidenze}
        </p>
      ) : null}
    </>
  );
}

/** Extra effettivo e recuperi maturati/fruiti accanto alle rettifiche. */
export function DailyRecordRecoveryNotes({ record }: DailyRecordProps) {
  return (
    <>
      <span className="text-xs text-gray-500">
        Effettivo extra: {formatHours(record.effective_extra_minutes)}
      </span>
      {record.grants_recovery_day ? (
        <span className="text-xs font-medium text-violet-700">
          Recupero maturato: {record.recovery_day_credit} giorno
        </span>
      ) : null}
      {record.uses_recovery_day ? (
        <span className="text-xs font-medium text-fuchsia-700">
          Recupero fruito: {record.recovery_day_debit} giorno
        </span>
      ) : null}
    </>
  );
}
