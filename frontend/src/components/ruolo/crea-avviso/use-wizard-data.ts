"use client";

import { useEffect, useMemo, useState } from "react";

import { sendCreaAvviso } from "@/lib/ruolo-crea-avviso-api";
import type { DraftOut, RateOut, SubjectYearCheck } from "@/types/ruolo-crea-avviso";

import { errorMessage, useDebounced, useResource } from "./shared";
import { toDraftIn, type WizardState } from "./state";

export const PREVIEW_DELAY_MS = 300;

/** Issues that still block the year: the draft being edited does not block itself. */
export function blockingIssues(check: SubjectYearCheck, draftId: string | null) {
  return check.issues.filter((issue) => !(issue.code === "bozza_esistente" && draftId !== null && issue.draft_id === draftId));
}

export type YearStatus = {
  check: SubjectYearCheck | null;
  checkError: string | null;
  rate: RateOut | null;
  ratesLoaded: boolean;
  ratesError: string | null;
  ready: boolean;
};

/** Subject/year check and the year rates, loaded whatever step is open. */
export function useYearStatus(token: string, state: WizardState, ratesRevision: number): YearStatus {
  const checkPath = state.subject ? `/soggetti/${state.subject.subject_id}/verifica?anno=${state.anno}` : null;
  const check = useResource<SubjectYearCheck>(token, checkPath);
  const rates = useResource<RateOut[]>(token, "/aliquote", ratesRevision);
  const rate = rates.data?.find((item) => item.anno_tributario === state.anno) ?? null;
  const yearOk = check.data !== null && (check.data.allowed || blockingIssues(check.data, state.draftId).length === 0);
  return {
    check: check.data,
    checkError: check.error,
    rate,
    ratesLoaded: rates.data !== null,
    ratesError: rates.error,
    ready: yearOk && rate !== null && rate.aliquota_0985 !== null,
  };
}

type PreviewState = { payload: string | null; data: DraftOut | null; error: string | null };

/** Live calculation: POST /calcolo once the lines stop changing. */
export function usePreview(token: string, state: WizardState, enabled: boolean) {
  const payload = useMemo(() => {
    const body = enabled ? toDraftIn(state) : null;
    return body ? JSON.stringify(body) : null;
  }, [enabled, state]);
  const debounced = useDebounced(payload, PREVIEW_DELAY_MS);
  const [result, setResult] = useState<PreviewState>({ payload: null, data: null, error: null });
  useEffect(() => {
    if (debounced === null) return;
    let active = true;
    sendCreaAvviso<DraftOut>(token, "POST", "/calcolo", JSON.parse(debounced)).then(
      (data) => active && setResult({ payload: debounced, data, error: null }),
      (error: unknown) => active && setResult({ payload: debounced, data: null, error: errorMessage(error) }),
    );
    return () => { active = false; };
  }, [token, debounced]);
  const current = payload !== null && result.payload === payload;
  return {
    preview: current ? result.data : null,
    error: current ? result.error : null,
    pending: payload !== null && !current,
  };
}
