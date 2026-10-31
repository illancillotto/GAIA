"use client";

import { Badge } from "@/components/ui/badge";
import type { PresenzeDailyRecord } from "@/types/api";

import {
  calendarCellClass,
  detailTone,
  formatDateLabel,
  formatHours,
  punchTimeLabel,
  recordAnomalyCount,
  requestBadgeLabel,
  type PresenzeCalendarDay,
} from "./presenze-calendar";

type PresenzeCalendarRecordCellProps = {
  day: PresenzeCalendarDay;
  record: PresenzeDailyRecord;
  onOpenDailyRecord: (recordId: string) => void;
};

export function PresenzeCalendarRecordCell({ day, record, onOpenDailyRecord }: PresenzeCalendarRecordCellProps) {
  const status = record.detail_status || record.stato || "Regolare";
  const requestLabel = requestBadgeLabel(record);
  const anomalyCount = recordAnomalyCount(record);
  const workedMinutes: Array<[string, number | null]> = [
    ["Ord", record.ordinary_minutes],
    ["Extra", record.effective_extra_minutes],
    ["Ass", record.absence_minutes],
  ];

  return (
    <button
      aria-label={`Apri dettaglio presenze ${formatDateLabel(record.work_date)}`}
      className={calendarCellClass(record, day.isCurrentMonth, day.isToday)}
      type="button"
      onClick={() => onOpenDailyRecord(record.id)}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className={`text-base font-semibold ${day.isCurrentMonth ? "text-gray-900" : "text-gray-400"}`}>{day.dayNumber}</p>
          <p className="mt-0.5 text-[11px] font-medium text-gray-500">{record.detail_programmed_schedule || record.schedule_code || "Orario n/d"}</p>
        </div>
        <Badge variant={detailTone(record)}>{status}</Badge>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-1.5 text-[11px] text-gray-600">
        {workedMinutes.map(([label, minutes]) => (
          <span key={label} className="rounded-lg bg-white/75 px-2 py-1">
            {label} {formatHours(minutes ?? 0)}
          </span>
        ))}
        <span className="rounded-lg bg-white/75 px-2 py-1">KM {record.km_value ?? 0}</span>
      </div>
      {record.punches.length > 0 ? (
        <div className="mt-2 flex flex-wrap gap-1">
          {record.punches.slice(0, 2).map((punch) => (
            <span key={punch.id} className="rounded-full bg-white/80 px-2 py-0.5 text-[10px] text-gray-600">
              {punchTimeLabel(punch.entry_time)}-{punchTimeLabel(punch.exit_time)}
            </span>
          ))}
          {record.punches.length > 2 ? <span className="rounded-full bg-white/80 px-2 py-0.5 text-[10px] text-gray-500">+{record.punches.length - 2}</span> : null}
        </div>
      ) : null}
      {requestLabel || anomalyCount > 0 ? (
        <div className="mt-2 flex flex-wrap gap-1">
          {requestLabel ? <span className="rounded-full bg-white/80 px-2 py-0.5 text-[10px] text-gray-600">{requestLabel}</span> : null}
          {anomalyCount > 0 ? <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">{anomalyCount} anomalie</span> : null}
        </div>
      ) : null}
    </button>
  );
}
