import { Badge } from "@/components/ui/badge";
import { AVVENTIZIO_INAZ_NOTICE } from "@/lib/presenze-avventizio-hours";
import type { PresenzeDailyRecord } from "@/types/api";

export const AVVENTIZIO_INAZ_NOTICE_TONE = "bg-orange-100 text-orange-800 ring-1 ring-inset ring-orange-400 hover:bg-orange-200";

function avventizioInazNotice(record: PresenzeDailyRecord): boolean {
  return Boolean(record.avventizio_hours_label && record.avventizio_inaz_anomaly);
}

/** Avventizi are paid by the hour: an accepted day that INAZ marks as anomalous is orange, not red. */
export function dayCellTone(record: PresenzeDailyRecord, fallback: string): string {
  return avventizioInazNotice(record) ? AVVENTIZIO_INAZ_NOTICE_TONE : fallback;
}

export function dayCellTooltip(record: PresenzeDailyRecord, fallback: string): string {
  if (!record.avventizio_hours_label) return fallback;
  return record.avventizio_inaz_anomaly ? record.avventizio_hours_label + " · " + AVVENTIZIO_INAZ_NOTICE : record.avventizio_hours_label;
}

export function GaiaStatusBadges({ record }: { record: PresenzeDailyRecord }) {
  return (
    <>
      {record.operational_status === "in_analysis" ? <Badge variant="warning">GAIA in analisi</Badge> : null}
      {record.operational_status === "blocking" ? <Badge variant="danger">GAIA bloccante</Badge> : null}
      {avventizioInazNotice(record) ? <Badge variant="warning" className={AVVENTIZIO_INAZ_NOTICE_TONE}>{AVVENTIZIO_INAZ_NOTICE}</Badge> : null}
    </>
  );
}
