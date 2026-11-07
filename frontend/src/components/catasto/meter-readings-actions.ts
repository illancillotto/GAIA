import { catastoGetMeterReading, catastoListMeterReadings } from "@/lib/api/catasto";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr } from "@/lib/presentation";

import { meterReadingsQuery, type MeterReadingsState } from "./use-meter-readings-state";

export function createMeterReadingsActions(s: MeterReadingsState, subjectId: string | undefined) {
  async function refreshReadings() {
    if (!s.anno) return;
    const token = getStoredAccessToken();
    if (!token) return;
    const result = await catastoListMeterReadings(token, meterReadingsQuery(s, subjectId));
    s.setData(result);
  }

  async function openDetail(id: string) {
    const token = getStoredAccessToken();
    if (!token) return;
    try {
      s.setDetail(await catastoGetMeterReading(token, id));
    } catch (e) {
      s.setError(errorMessageOr(e, "Dettaglio lettura non disponibile"));
    }
  }

  function resetFilters() {
    s.setDistrettoId("");
    s.setPuntoConsegna("");
    s.setMatricola("");
    s.setCodiceFiscale("");
    s.setQuickFilter("all");
    s.setOperationalFilter("all");
    s.setValidationFilter("all");
    s.setRecordTab("meter");
  }

  return {
    refreshReadings,
    openDetail,
    resetFilters,
  };
}
