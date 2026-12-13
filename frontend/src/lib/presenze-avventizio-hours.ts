import type { PresenzeDailyRecord, PresenzeDailyRecordListResponse } from "@/types/api";

export const AVVENTIZIO_INAZ_NOTICE = "Su INAZ la giornata è in anomalia";

/** Avventizi are paid by the hour: an accepted day is shown as fine, with the worked hours as a note. */
export function withAvventizioHours(record: PresenzeDailyRecord): PresenzeDailyRecord {
  const label = record.avventizio_hours_label;
  if (!label) return record;
  return { ...record, operational_status: "ok", operational_notes: [label, ...record.operational_notes.filter((note) => note !== label)] };
}

export function withAvventizioHoursList(response: PresenzeDailyRecordListResponse): PresenzeDailyRecordListResponse {
  return { ...response, items: response.items.map(withAvventizioHours) };
}
