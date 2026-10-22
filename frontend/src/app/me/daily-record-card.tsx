import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import type { PresenzeDailyRecord } from "@/types/api";

export function formatDateLabel(value: string): string {
  return new Intl.DateTimeFormat("it-IT", {
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(`${value}T00:00:00`));
}

export function requestBadgeLabel(record: PresenzeDailyRecord): string | null {
  if (record.resolved_absence_cause) return record.resolved_absence_cause.replaceAll("_", " ");
  if (record.request_description) return record.request_description;
  return null;
}

function hasWorkedTime(record: PresenzeDailyRecord): boolean {
  if ((record.operational_worked_minutes ?? 0) > 0) return true;
  if ((record.ordinary_minutes ?? 0) > 0) return true;
  if ((record.effective_extra_minutes ?? 0) > 0) return true;
  return record.punches.some((punch) => Boolean(punch.entry_time || punch.exit_time));
}

function isWeekendRecord(record: PresenzeDailyRecord): boolean {
  const day = new Date(`${record.work_date}T00:00:00`).getDay();
  return day === 0 || day === 6;
}

function isUnworkedWeekendRecord(record: PresenzeDailyRecord): boolean {
  return isWeekendRecord(record) && !hasWorkedTime(record);
}

function detailTone(record: PresenzeDailyRecord): "danger" | "warning" | "success" | "info" | "neutral" {
  if (isUnworkedWeekendRecord(record)) return "info";
  if ((record.detail_anomalies?.length ?? 0) > 0 || record.special_day) return "warning";
  if ((record.effective_extra_minutes ?? 0) > 0) return "success";
  return "neutral";
}

export function DailyRecordCard({
  record,
  className,
  actionLabel,
  onOpen,
  children,
}: {
  record: PresenzeDailyRecord;
  className: string;
  actionLabel: string;
  onOpen: (recordId: string) => Promise<void>;
  children: ReactNode;
}) {
  return (
    <div className={className}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-gray-900">{formatDateLabel(record.work_date)}</p>
          <p className="mt-1 text-xs text-gray-500">{record.detail_programmed_schedule || record.schedule_code || "Orario non disponibile"}</p>
        </div>
        <Badge variant={detailTone(record)}>{record.detail_status || record.stato || "Regolare"}</Badge>
      </div>
      {children}
      <button className="mt-3 text-xs font-medium text-[#1D4E35] transition hover:text-[#173527]" type="button" onClick={() => void onOpen(record.id)}>
        {actionLabel}
      </button>
      {requestBadgeLabel(record) ? <p className="mt-3 text-xs text-gray-500">{requestBadgeLabel(record)}</p> : null}
    </div>
  );
}
